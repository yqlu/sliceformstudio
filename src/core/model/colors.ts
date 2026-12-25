import type { HexColor } from '../brand.ts';
import type { StrandPart } from '../pattern/strand.ts';
import type { ColorGroup, PaintedStrand } from './design.ts';

export const isPart = ([from, to]: StrandPart): boolean => 0 <= from && from <= to && to <= 1;

/** Makes one group of those with the same color. The first one keeps its place, id and name. */
export function mergeSameColors(colors: readonly ColorGroup[]): readonly ColorGroup[] {
  const merged = new Map<HexColor, ColorGroup>();
  for (const group of colors) {
    const first = merged.get(group.color);
    merged.set(group.color, first ? { ...first, strips: [...first.strips, ...group.strips] } : group);
  }
  return [...merged.values()];
}

type PaintedStrip = readonly PaintedStrand[];

/** Strips that end up without strands go away, and so do colors without strips. */
export const changeStrips = (
  colors: readonly ColorGroup[],
  change: (strip: PaintedStrip) => PaintedStrip,
): readonly ColorGroup[] =>
  colors
    .map((color) => ({ ...color, strips: color.strips.map(change).filter((strip) => strip.length > 0) }))
    .filter(({ strips }) => strips.length > 0);
