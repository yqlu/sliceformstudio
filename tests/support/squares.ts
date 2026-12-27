import { defined, groupId, tileId } from '../../src/core/brand.ts';
import { ringOf } from '../../src/core/exact/cyclotomicRing.ts';
import { rotationStep } from '../../src/core/exact/ring.ts';
import { identity } from '../../src/core/geometry/space.ts';
import type { ExactGroup } from '../../src/core/model/design.ts';
import { sizeOf } from './exact.ts';
import { EXACT_TILES } from './randomCommands.ts';

export const SQUARE = defined(EXACT_TILES[1], 'square');

export type Cell = readonly [x: number, y: number];
/** A group of squares at whole places. */
export function squares(name: string, cells: readonly Cell[]): ExactGroup {
  const size = sizeOf(2);
  const ring = ringOf(size.order);
  return {
    kind: 'exact',
    id: groupId(name),
    ring: size,
    toCanvas: identity(),
    crop: null,
    tiles: cells.map(([x, y], i) => ({
      id: tileId(`${name}/${i}`),
      def: SQUARE.id,
      rotation: rotationStep(0, size.order),
      vertex0: ring.add(ring.times(ring.power(0), x), ring.times(ring.power(1), y)),
    })),
  };
}
