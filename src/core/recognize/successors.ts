import type { TileDefId, TileId } from '../brand.ts';
import { identity } from '../geometry/space.ts';
import type { Successor } from '../model/colors.ts';
import type { Design } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import { isDrawn } from '../model/tile.ts';
import { strandsIn } from '../pattern/strandsIn.ts';
import { findSuccessors } from './strands.ts';
import type { TileReading } from './tile.ts';

type Successors = readonly Successor[];

/**
 * For each strand of a tile, the one in its place now that shapes are exact. null if they are the same ones, or if they can't be
 * matched. An inferred tile goes by its neighbors, whose strands have moved a little.
 */
export function successorsFrom(
  before: Design,
  after: Design,
  readings: ReadonlyMap<TileDefId, TileReading>,
): (tile: TileId) => Successors | null {
  const index = indexDesign(before);
  const [then, now] = [strandsIn(index), strandsIn(indexDesign(after))];
  const known = new Map<string, Successors | null>();
  return (id) => {
    const { def } = index.tile(id);
    const reading = readings.get(def.id);
    if (isDrawn(def)) return reading?.successors ?? null;
    const [from, to] = [then.of(id), now.of(id)];
    const key = `${from.id} ${to.id}`;
    const found =
      known.get(key) ?? findSuccessors(from.strands, to.strands, reading?.toMeasured ?? identity());
    known.set(key, found);
    return found;
  };
}
