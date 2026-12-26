import { type StrandIndex, strandIndex } from '../brand.ts';
import { sortedBy } from '../geometry/numeric.ts';
import { changeStrips, type Successor, succeededBy } from '../model/colors.ts';
import type { Design, PaintedStrand } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import type { Strand } from '../pattern/strand.ts';
import { type SharedStrands, strandsIn } from '../pattern/strandsIn.ts';

/**
 * Moves the colors from the strands that tiles had to the ones that they have after a change, which can be a change to the
 * tiles next to an inferred one. The colors of strands without a successor go away. The strips they were in keep theirs if they
 * run through other strands.
 */
export function moveColors(before: Design, after: Design): Design {
  const { palette, groups, links, colors } = after;
  const isSame = before.palette === palette && before.groups === groups && before.links === links;
  if (colors.length === 0 || isSame) return after;
  const [old, now] = [strandsIn(indexDesign(before)), strandsIn(indexDesign(after))];
  const known = new Map<string, Successors>();
  const successorsOf = (from: SharedStrands, to: SharedStrands): Successors => {
    const key = `${from.id} ${to.id}`;
    const found = known.get(key) ?? findSuccessors(from.strands, to.strands);
    known.set(key, found);
    return found;
  };
  let hasMoved = false;
  const moved = (painted: PaintedStrand): readonly PaintedStrand[] => {
    const [from, to] = [old.of(painted.tile), now.of(painted.tile)];
    if (from.strands === to.strands) return [painted];
    const next = successorsOf(from, to).get(painted.strand);
    if (next?.strand === painted.strand && !next.reversed) return [painted];
    hasMoved = true;
    return next ? [succeededBy(painted, next)] : [];
  };
  const changed = changeStrips(colors, (strip) => strip.flatMap(moved));
  return hasMoved ? { ...after, colors: changed } : after;
}

type Successors = ReadonlyMap<StrandIndex, Successor>;
type StrandEnds = Pick<Strand, 'start' | 'end'>;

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
