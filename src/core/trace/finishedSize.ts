import { defined, type GroupId } from '../brand.ts';
import { convexHull } from '../geometry/hull.ts';
import { EDGE_UNIT } from '../geometry/numeric.ts';
import { type Polygon, polygonEdges } from '../geometry/polygon.ts';
import { apply, type Point } from '../geometry/space.ts';
import { add, cross, direction, distance, dot, norm, scale, subtract } from '../geometry/vector.ts';
import type { Design } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import type { Strand } from '../pattern/strand.ts';
import type { TracedGroup } from './strip.ts';

/** px of the design. */
export interface FinishedSize {
  /** The longer side. */
  readonly length: number;
  readonly width: number;
}

export interface FinishedPiece extends FinishedSize {
  /** There are others that are smaller. */
  readonly isOneOfSeveral: boolean;
  /** Some of its edges are linked, so it isn't flat any more when it is put together. */
  readonly isLinked: boolean;
}

/**
 * How large the finished piece is, or the largest one of several. Each group lies flat by itself, whatever it is linked to.
 * Paper stands on its edge along the middle of each strip, so the width that strips are drawn with doesn't count. null if there
 * are no strips.
 */
export function finishedSize(design: Design, traced: readonly TracedGroup[]): FinishedPiece | null {
  const index = indexDesign(design);
  const pieces = new Map(design.groups.map(({ id }): [GroupId, Point<'group'>[]] => [id, []]));
  for (const { strips, strands } of traced) {
    for (const { path, extended } of strips) {
      path.forEach(({ strand: { tile, strand: number }, reversed }, i) => {
        const strand = defined(strands.get(tile)?.[number], 'strand');
        const isTip = (atStart: boolean) =>
          atStart !== reversed ? i === 0 && extended.start : i === path.length - 1 && extended.end;
        const tips = [true, false].filter(isTip).map((atStart) => tipOf(strand, atStart, design));
        const { group, toGroup } = index.tile(tile);
        const points = [...strand.vertices, ...tips].map((point) => apply(toGroup, point));
        pieces.get(group.id)?.push(...points);
      });
    }
  }
  const boxes = [...pieces].flatMap(([group, points]) => {
    const box = smallestBox(points);
    return box ? [{ ...box, group }] : [];
  });
  const [largest] = boxes.toSorted((a, b) => b.length * b.width - a.length * a.width);
  if (!largest) return null;
  const { group, length, width } = largest;
  return { length, width, isOneOfSeveral: boxes.length > 1, isLinked: index.links(group).length > 0 };
}

/** Where the paper ends that sticks out past a slit at the end of a strip. */
function tipOf({ start, end, vertices }: Strand, atStart: boolean, { settings }: Design): Point<'tile'> {
  const { point, bend } = atStart ? start : end;
  const before = defined(vertices.at(atStart ? 1 : -2), 'vertex');
  const outwards = bend ? scale(bend.heading, -1) : subtract(point, before);
  const length = norm(outwards);
  return length > 0 ? add(point, scale(outwards, (settings.extension * EDGE_UNIT) / length)) : point;
}

/** The smallest box around some points, whichever way it is turned. null if there are none. */
export function smallestBox(points: readonly Point<'group'>[]): FinishedSize | null {
  const hull = convexHull(points);
  return hull.length > 0 ? boxAround(hull) : boxAlong(points);
}

/** One side of the smallest box lies along a side of the hull, so no other directions have to be tried. */
function boxAround(hull: Polygon<'group'>): FinishedSize | null {
  let smallest: FinishedSize | null = null;
  for (const side of polygonEdges(hull)) {
    const along = direction(side);
    const scale = Math.hypot(along.x, along.y);
    const sides = [
      range(hull.map((corner) => dot(along, corner))) / scale,
      range(hull.map((corner) => cross(along, corner))) / scale,
    ];
    const [length, width] = [Math.max(...sides), Math.min(...sides)];
    if (!smallest || length * width < smallest.length * smallest.width) smallest = { length, width };
  }
  return smallest;
}

/** For points on one line, such as those of a single straight strip. */
function boxAlong(points: readonly Point<'group'>[]): FinishedSize | null {
  const [first] = points;
  if (!first) return null;
  const farthestFrom = (from: Point<'group'>) =>
    points.reduce((farthest, point) => (distance(from, point) > distance(from, farthest) ? point : farthest));
  const end = farthestFrom(first);
  return { length: distance(end, farthestFrom(end)), width: 0 };
}

const range = (values: readonly number[]): number => Math.max(...values) - Math.min(...values);
