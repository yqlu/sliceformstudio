import { defined, type EdgeIndex, edgeIndex, tileDefId } from '../brand.ts';
import type { Command } from '../commands/command.ts';
import { lengthVector, sizeOfLength } from '../exact/length.ts';
import { commonSize, type ExactLength } from '../exact/ring.ts';
import { near, sortedBy } from '../geometry/numeric.ts';
import type { DesignIndex } from '../model/designIndex.ts';
import { isKnown, type KnownShape, sidesOf } from '../model/exactShape.ts';
import { sameData } from '../model/sameData.ts';
import { shapeVertices } from '../model/shape.ts';
import type { TileDef, TileShape } from '../model/tile.ts';
import { SAME } from '../tolerances.ts';
import { type Gap, gapsIn } from './gaps.ts';
import { type RoundedFit, roundedFit } from './roundedFit.ts';

/** The gaps of the same group that the same tile fills, among them this one. A tile can be turned, but not flipped. */
export const gapsLike = (index: DesignIndex, gap: Gap): readonly Gap[] =>
  gapsIn(index, gap.group).filter((other) => fitOf(gap.shape, other) !== null);

/** The tile of the palette that has the shape of a gap. Of several that fit equally well, the last one, which is the newest. */
export function fillerFor({ design }: DesignIndex, gap: Gap): TileDef | null {
  const fitting = design.palette.flatMap((def) => {
    const fit = fitOf(def.shape, gap);
    return fit ? [{ def, off: fit.off }] : [];
  });
  const least = Math.min(...fitting.map(({ off }) => off));
  return fitting.findLast(({ off }) => near(off, least, SAME.place))?.def ?? null;
}

export interface Filling {
  /** What fills them. It is among the commands if the palette has none yet. */
  readonly def: TileDef;
  readonly commands: readonly Command[];
}

/** Fills gaps that have the same shape. Nothing that is there already moves. */
export function fill(index: DesignIndex, gaps: readonly [Gap, ...Gap[]], newId: () => string): Filling {
  const [{ shape }] = gaps;
  const known = fillerFor(index, gaps[0]);
  const def: TileDef = known ?? { id: tileDefId(newId()), shape, motif: { kind: 'none' } };
  const joins = gaps.flatMap((gap): readonly Command[] => {
    const fit = fitOf(def.shape, gap);
    if (!fit) return [];
    const edge = edgeIndex(fit.edge + fit.side, gap.edges.length);
    const fixed = defined(gap.edges[fit.side], 'edge around the gap');
    // No tile lies over a gap, so there is nothing that it could overlap.
    return [{ kind: 'joinEdges', fixed, moving: { def: def.id, edge }, mayOverlap: true }];
  });
  return { def, commands: known ? joins : [{ kind: 'addTileDef', def }, ...joins] };
}

/** How a tile lies in a gap. */
interface Fit extends RoundedFit {
  /** The one that lies on side 0 of the gap. */
  readonly edge: EdgeIndex;
}

/** null if it couldn't be joined on all sides. */
function fitOf(shape: TileShape, gap: Gap): Fit | null {
  const count = shapeVertices(shape).length;
  if (count !== gap.edges.length) return null;
  const { shape: wanted } = gap;
  const fits = Array.from({ length: count }, (_, i) => edgeIndex(i, count)).flatMap(
    (edge): readonly Fit[] => {
      if (gap.isExact && isKnown(wanted)) {
        // All others would make the group a measured one.
        return isKnown(shape) && isSameFrom(shape, edge, wanted) ? [{ edge, side: 0, off: 0 }] : [];
      }
      const fit = roundedFit(shape, edge, gap.lines);
      return fit ? [{ edge, ...fit }] : [];
    },
  );
  return sortedBy(fits, ({ off }) => off)[0] ?? null;
}

function isSameFrom(shape: KnownShape, first: number, other: KnownShape): boolean {
  const [own, wanted] = [sidesOf(shape), sidesOf(other)];
  return (
    wanted.angles.every((angle, i) => sameData(angle, own.angles[(first + i) % own.angles.length])) &&
    wanted.lengths.every((length, i) =>
      isSameLength(length, defined(own.lengths[(first + i) % own.lengths.length], 'side')),
    )
  );
}

/** One length can be written in several ways. */
function isSameLength(a: ExactLength, b: ExactLength): boolean {
  if (sameData(a, b)) return true;
  const size = commonSize([sizeOfLength(a), sizeOfLength(b)]);
  return size !== null && sameData(lengthVector(a, size), lengthVector(b, size));
}
