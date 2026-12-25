import { defined } from '../brand.ts';
import { contains } from '../geometry/polygon.ts';
import { apply, type Point } from '../geometry/space.ts';
import { distance, dot, type Line, scale, subtract } from '../geometry/vector.ts';
import { shapeEdges, shapeVertices } from '../model/shape.ts';
import type { TileDef } from '../model/tile.ts';
import { templateFrame } from '../pattern/customTemplate.ts';
import { strandStops } from './trial.ts';

/** Divided by the distance in px to the 8th power. Two corners cost 1 at 3.9 px, and 256 at half of that. */
const CORNER_REPULSION = 50_000;
/** px from the tile's edge at which a control point starts to be pushed back. */
const EDGE_MARGIN = 5;

/** What a varied definition adds to the total, to keep its strands apart and inside the tile. */
export function repulsion(def: TileDef): number {
  const strands = strandStops(def);
  const corners = strands.flatMap(({ stops }) => stops.filter((stop) => !stop.crossing).map((s) => s.point));
  let total = 0;
  for (const [i, corner] of corners.entries()) {
    for (let j = 0; j < i; j++) {
      const apart = subtract(corner, defined(corners[j], 'corner'));
      total += CORNER_REPULSION / dot(apart, apart) ** 4;
    }
  }
  if (def.motif.kind !== 'custom') return total;

  // This looks at the control points themselves, not at the strands. With mirrorExtend the last one only sets
  // a direction, so it may lie far outside a tile whose strands are all inside.
  def.motif.templates.forEach((template, i) => {
    const uses = strands.filter((strand) => strand.template === i).length;
    if (uses === 0) return;
    const frame = templateFrame(def.shape, template);
    for (const point of template.controlPoints) total += uses * outsidePenalty(def, apply(frame, point));
  });
  return total;
}

function outsidePenalty({ shape }: TileDef, point: Point<'tile'>): number {
  const away = Math.min(...shapeEdges(shape).map((edge) => distanceToSegment(point, edge)));
  if (!contains(shapeVertices(shape), point)) return 1 + away ** 2;
  return away < EDGE_MARGIN ? 1 - away / EDGE_MARGIN : 0;
}

function distanceToSegment(point: Point<'tile'>, [from, to]: Line<'tile'>): number {
  const along = subtract(to, from);
  const offset = subtract(point, from);
  const t = dot(offset, along) / dot(along, along);
  if (t < 0) return distance(point, from);
  if (t > 1) return distance(point, to);
  return distance(offset, scale(along, t));
}
