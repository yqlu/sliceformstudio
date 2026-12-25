import { defined } from '../brand.ts';
import { contains } from '../geometry/polygon.ts';
import type { Point } from '../geometry/space.ts';
import {
  alongEdge,
  cross,
  direction,
  distance,
  dot,
  type Line,
  scale,
  subtract,
} from '../geometry/vector.ts';
import { shapeEdges, shapeVertices } from '../model/shape.ts';
import type { TileDef, TileShape } from '../model/tile.ts';
import { generateStrands } from '../pattern/generate.ts';
import { segmentsOf } from '../pattern/strand.ts';
import { strandStops } from './trial.ts';

/** Divided by the distance in px to the 8th power. Two corners cost 1 at 3.9 px, and 256 at half of that. */
const CORNER_REPULSION = 50_000;
/** px from the tile's edge at which a corner starts to be pushed back. */
const EDGE_MARGIN = 5;

/** What a varied definition adds to the total, to keep its strands apart and inside the tile. */
export const repulsion = (def: TileDef): number => crowding(def) + leaving(def);

/** Rises steeply when two corners come close to each other. */
export function crowding(def: TileDef): number {
  const corners = strandStops(def).flatMap(({ stops }) =>
    stops.filter((stop) => !stop.crossing).map((stop) => stop.point),
  );
  let total = 0;
  for (const [i, corner] of corners.entries()) {
    for (let j = 0; j < i; j++) {
      const apart = subtract(corner, defined(corners[j], 'corner'));
      total += CORNER_REPULSION / dot(apart, apart) ** 4;
    }
  }
  return total;
}

/**
 * Rises when a strand of a Custom motif comes close to the edge of the tile, and faster once it is outside.
 * Other motifs don't need it: no angle within their range that keeps the strands takes them out of the tile.
 */
export function leaving(def: TileDef): number {
  const { shape, motif } = def;
  if (motif.kind !== 'custom') return 0;
  const notched = hasNotch(shape);
  let total = 0;
  for (const { vertices, template } of generateStrands(def)) {
    const { symmetry } = defined(motif.templates[defined(template, 'template')], 'template');
    // The two halves of a mirrored strand have the same corners, except for one in the middle.
    const share = (i: number, last: number) => (symmetry === 'none' || 2 * i === last ? 1 : 1 / 2);
    const corners = vertices.slice(1, -1).map((corner) => edgePenalty(shape, corner));
    corners.forEach((penalty, i) => {
      total += share(i, corners.length - 1) * penalty;
    });
    if (!notched) continue;
    segmentsOf(vertices).forEach((piece, i, pieces) => {
      // A corner that is outside has already been counted.
      if (isOutside(corners[i - 1]) || isOutside(corners[i])) return;
      // Unlike a corner, a straight piece may touch the edge of the tile, so this starts at 0.
      for (const point of detours(shape, piece)) {
        total += share(i, pieces.length - 1) * distanceToEdges(shape, point) ** 2;
      }
    });
  }
  return total;
}

/** From 0 at 5 px inside the tile to 1 on its edge, and more than that outside. */
function edgePenalty(shape: TileShape, point: Point<'tile'>): number {
  const away = distanceToEdges(shape, point);
  if (!contains(shapeVertices(shape), point)) return 1 + away ** 2;
  return away < EDGE_MARGIN ? 1 - away / EDGE_MARGIN : 0;
}
const isOutside = (penalty = 0): boolean => penalty > 1;

/** Only a notch lets a straight piece leave the tile between two ends that are inside. */
function hasNotch(shape: TileShape): boolean {
  const edges = shapeEdges(shape);
  const turns = edges.map((edge, i) =>
    cross(direction(edge), direction(defined(edges[(i + 1) % edges.length], 'edge'))),
  );
  return Math.min(...turns) < 0 && Math.max(...turns) > 0;
}

/** The middle of every part of a straight piece that is outside the tile, for a piece with both ends inside. */
function detours(shape: TileShape, piece: Line<'tile'>): readonly Point<'tile'>[] {
  const heading = direction(piece);
  const cuts = shapeEdges(shape).flatMap((edge) => {
    const [offset, along] = [subtract(edge[0], piece[0]), direction(edge)];
    const det = cross(heading, along);
    const t = cross(offset, along) / det;
    const u = cross(offset, heading) / det;
    return t > 0 && t < 1 && u >= 0 && u <= 1 ? [t] : [];
  });
  const stops = [0, ...cuts.sort((a, b) => a - b), 1];
  return stops
    .slice(1)
    .map((to, i) => alongEdge(piece, 1 - (defined(stops[i], 'cut') + to) / 2))
    .filter((middle) => !contains(shapeVertices(shape), middle));
}

const distanceToEdges = (shape: TileShape, point: Point<'tile'>): number =>
  Math.min(...shapeEdges(shape).map((edge) => distanceToSegment(point, edge)));

function distanceToSegment(point: Point<'tile'>, [from, to]: Line<'tile'>): number {
  const along = subtract(to, from);
  const offset = subtract(point, from);
  const t = dot(offset, along) / dot(along, along);
  if (t < 0) return distance(point, from);
  if (t > 1) return distance(point, to);
  return distance(offset, scale(along, t));
}
