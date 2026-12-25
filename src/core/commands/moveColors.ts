import { type StrandIndex, strandIndex, type TileId } from '../brand.ts';
import { sortedBy } from '../geometry/numeric.ts';
import { changeStrips, type Successor, succeededBy } from '../model/colors.ts';
import type { Design, PaintedStrand } from '../model/design.ts';
import { indexDesign, type PlacedTile } from '../model/designIndex.ts';
import type { StrandSpec } from '../model/tile.ts';
import { generateStrands } from '../pattern/generate.ts';
import type { Strand } from '../pattern/strand.ts';

/** Strands or specs, which end in the same places. */
type StrandEnds = Pick<Strand | StrandSpec, 'start' | 'end'>;

/**
 * Moves the colors from the strands that tiles had to the ones that they have after a change. The colors of strands without a
 * successor go away. The strips they were in keep theirs if they run through other strands.
 */
export function moveColors(before: Design, after: Design): Design {
  // Finding everything in a large design takes a while.
  if (after.colors.length === 0 || before === after) return after;
  const [old, now] = [indexDesign(before), indexDesign(after)];
  const known = new Map<TileId, Successors>();
  const successorsOn = (tile: TileId): Successors => {
    const found = known.get(tile) ?? findSuccessors(strandsOn(old.tile(tile)), strandsOn(now.tile(tile)));
    known.set(tile, found);
    return found;
  };
  const moved = (painted: PaintedStrand): readonly PaintedStrand[] => {
    if (hasSameStrands(old.tile(painted.tile), now.tile(painted.tile))) return [painted];
    const next = successorsOn(painted.tile).get(painted.strand);
    return next ? [succeededBy(painted, next)] : [];
  };
  return { ...after, colors: changeStrips(after.colors, (strip) => strip.flatMap(moved)) };
}

/** Tiles that no command has touched are the same ones, and definitions too. */
const hasSameStrands = (a: PlacedTile, b: PlacedTile): boolean =>
  a.tile.ownStrands === b.tile.ownStrands && (a.tile.ownStrands !== undefined || a.def === b.def);

const strandsOn = ({ tile, def }: PlacedTile): readonly StrandEnds[] =>
  tile.ownStrands ?? generateStrands(def);

type Successors = ReadonlyMap<StrandIndex, Successor>;

/**
 * The successor of a strand connects the same two edges. If there are several, the one whose ends are the
 * nearest counts, and no strand succeeds two others.
 */
function findSuccessors(old: readonly StrandEnds[], now: readonly StrandEnds[]): Successors {
  const pairs = old.flatMap(({ start, end }, i) =>
    now.flatMap((next, j) =>
      [false, true].flatMap((reversed) => {
        const [from, to] = reversed ? [next.end, next.start] : [next.start, next.end];
        if (from.edge !== start.edge || to.edge !== end.edge) return [];
        const away = Math.abs(from.proportion - start.proportion) + Math.abs(to.proportion - end.proportion);
        return [{ old: strandIndex(i), strand: strandIndex(j), reversed, away }];
      }),
    ),
  );
  const successors = new Map<StrandIndex, Successor>();
  const taken = new Set<StrandIndex>();
  for (const { old: strand, ...next } of sortedBy(pairs, ({ away }) => away)) {
    if (successors.has(strand) || taken.has(next.strand)) continue;
    successors.set(strand, { strand: next.strand, reversed: next.reversed });
    taken.add(next.strand);
  }
  return successors;
}
