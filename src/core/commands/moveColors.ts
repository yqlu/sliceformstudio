import { type StrandIndex, strandIndex, type TileId } from '../brand.ts';
import { round6, sortedBy } from '../geometry/numeric.ts';
import { changeStrips } from '../model/colors.ts';
import type { Design, PaintedStrand } from '../model/design.ts';
import { indexDesign, type PlacedTile } from '../model/designIndex.ts';
import type { StrandSpec } from '../model/tile.ts';
import { generateStrands } from '../pattern/generate.ts';
import type { Strand } from '../pattern/strand.ts';

/** Strands or specs, which end in the same places. */
type StrandEnds = Pick<Strand | StrandSpec, 'start' | 'end'>;

/**
 * Moves the colors on some tiles from the strands they had to the ones they have after a change. The colors of
 * strands without a successor go away. The strips they were in keep theirs if they run through other strands.
 */
export function moveColors(before: Design, after: Design, tiles: ReadonlySet<TileId>): Design {
  const [old, now] = [indexDesign(before), indexDesign(after)];
  const known = new Map<TileId, Successors>();
  const successorsOn = (tile: TileId): Successors => {
    const found = known.get(tile) ?? findSuccessors(strandsOn(old.tile(tile)), strandsOn(now.tile(tile)));
    known.set(tile, found);
    return found;
  };
  const moved = (painted: PaintedStrand): readonly PaintedStrand[] => {
    if (!tiles.has(painted.tile)) return [painted];
    const next = successorsOn(painted.tile).get(painted.strand);
    if (!next) return [];
    const { part } = painted;
    const turned = part && next.reversed ? ([round6(1 - part[1]), round6(1 - part[0])] as const) : part;
    return [{ tile: painted.tile, strand: next.strand, ...(turned ? { part: turned } : {}) }];
  };
  return { ...after, colors: changeStrips(after.colors, (strip) => strip.flatMap(moved)) };
}

const strandsOn = ({ tile, def }: PlacedTile): readonly StrandEnds[] =>
  tile.ownStrands ?? generateStrands(def);

interface Successor {
  readonly strand: StrandIndex;
  /** It runs the other way. */
  readonly reversed: boolean;
}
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
