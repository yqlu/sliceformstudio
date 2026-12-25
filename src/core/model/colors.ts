import type { HexColor, StrandIndex } from '../brand.ts';
import { round6 } from '../geometry/numeric.ts';
import type { ColorGroup, PaintedStrand, StrandPart } from './design.ts';

export const isPart = ([from, to]: StrandPart): boolean => 0 <= from && from <= to && to <= 1;

/** Makes one group of those with the same color. The first one keeps its place and id. */
export function mergeSameColors(colors: readonly ColorGroup[]): readonly ColorGroup[] {
  const merged = new Map<HexColor, ColorGroup>();
  for (const group of colors) {
    const first = merged.get(group.color);
    merged.set(group.color, first ? { ...first, strips: [...first.strips, ...group.strips] } : group);
  }
  return [...merged.values()];
}

/** All strips of one color get another one. If that is there already, the two become one. */
export const changeColor = (
  colors: readonly ColorGroup[],
  from: HexColor,
  to: HexColor,
): readonly ColorGroup[] =>
  mergeSameColors(colors.map((group) => (group.color === from ? { ...group, color: to } : group)));

type PaintedStrip = readonly PaintedStrand[];

/** Strips that end up without strands go away, and so do colors without strips. */
export const changeStrips = (
  colors: readonly ColorGroup[],
  change: (strip: PaintedStrip) => PaintedStrip,
): readonly ColorGroup[] =>
  colors
    .map((color) => ({ ...color, strips: color.strips.map(change).filter((strip) => strip.length > 0) }))
    .filter(({ strips }) => strips.length > 0);

/** The strand that takes the place of another one when a tile changes. */
export interface Successor {
  readonly strand: StrandIndex;
  /** It runs the other way. */
  readonly reversed: boolean;
}

/** What is painted when a strand has another one in its place. */
export const succeededBy = (
  { tile, part }: PaintedStrand,
  { strand, reversed }: Successor,
): PaintedStrand => ({
  tile,
  strand,
  ...(part ? { part: reversed ? [round6(1 - part[1]), round6(1 - part[0])] : part } : {}),
});
