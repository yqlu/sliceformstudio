import { cropOf } from '../../core/crop/crop.ts';
import { contains } from '../../core/geometry/polygon.ts';
import { apply, invert, type Point } from '../../core/geometry/space.ts';
import { alongEdge } from '../../core/geometry/vector.ts';
import type { Group } from '../../core/model/design.ts';
import type { DesignIndex } from '../../core/model/designIndex.ts';
import type { SegmentRef } from '../../core/optimize/constraint.ts';
import { placeOf } from './spots.ts';

// What a crop cuts off isn't drawn, so nobody can pick it. Its other copies are still there.

export function isInCrop(group: Group, at: Point<'canvas'>): boolean {
  const crop = cropOf(group);
  return !crop || contains(crop, apply(invert(group.toCanvas), at));
}

/** Whether enough of a line can be seen to pick it. */
export function isSeen(index: DesignIndex, line: SegmentRef): boolean {
  const { group } = index.tile(line.strand.tile);
  if (!cropOf(group)) return true;
  const ends = placeOf(index, line);
  return [0.1, 0.3, 0.5, 0.7, 0.9].some((part) => isInCrop(group, alongEdge(ends, part)));
}
