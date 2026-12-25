import type { HexColor } from '../brand.ts';
import type { ColorGroup } from './design.ts';

/** Makes one group of those with the same color. The first one keeps its place, id and name. */
export function mergeSameColors(colors: readonly ColorGroup[]): readonly ColorGroup[] {
  const merged = new Map<HexColor, ColorGroup>();
  for (const group of colors) {
    const first = merged.get(group.color);
    merged.set(group.color, first ? { ...first, strips: [...first.strips, ...group.strips] } : group);
  }
  return [...merged.values()];
}
