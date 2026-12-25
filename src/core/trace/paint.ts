import { colorGroupId, type HexColor } from '../brand.ts';
import { mergeSameColors } from '../model/colors.ts';
import type { ColorGroup } from '../model/design.ts';
import {
  type ColoredStrips,
  hiddenColors,
  isSameStrip,
  recolorStrips,
  type StripRef,
  strandsOf,
} from './recolor.ts';
import type { TracedGroup } from './strip.ts';

/** Where a strip goes. */
export interface PaintPlace {
  /** null takes its color off. */
  readonly color: HexColor | null;
  /** Its place among the other strips of that color. Last, if left out. */
  readonly at?: number;
}

/**
 * Paints a strip, takes its color off, or moves it to another place in the order. Returns all colors as the strips have them
 * now, for the command `setColors`, or the same list if the strip is there already.
 */
export function paintStrip(
  colors: readonly ColorGroup[],
  traced: readonly TracedGroup[],
  ref: StripRef,
  { color, at }: PaintPlace,
): readonly ColorGroup[] {
  const group = traced.find((one) => one.group === ref.group);
  const strip = group?.strips[ref.strip];
  if (!group || !strip) return colors;
  const shown = recolorStrips(colors, traced);
  const from = shown.find(({ strips }) => strips.some((other) => isSameStrip(other, ref)));
  const isThere =
    (from?.color.color ?? null) === color &&
    (at === undefined || from?.strips.findIndex((other) => isSameStrip(other, ref)) === at);
  if (isThere) return colors;

  // Otherwise strips that a crop hides would lose their color, and colors their place in the list.
  const hidden = hiddenColors(colors, traced);
  const all = colors.map((one) => {
    const seen = shown.find(({ color: { id } }) => id === one.id);
    const rest = hidden.find(({ id }) => id === one.id);
    return { ...one, strips: [...(seen ? without(seen, ref) : []), ...(rest?.strips ?? [])] };
  });
  const painted = withStrip(mergeSameColors(all), strandsOf(strip, group), { color, at });
  return painted.filter(({ strips }) => strips.length > 0);
}

const without = ({ color, strips }: ColoredStrips, ref: StripRef): ColorGroup['strips'] =>
  color.strips.filter((_, i) => {
    const strip = strips[i];
    return !strip || !isSameStrip(strip, ref);
  });

function withStrip(
  colors: readonly ColorGroup[],
  strip: ColorGroup['strips'][number],
  { color, at }: { readonly color: HexColor | null; readonly at: number | undefined },
): readonly ColorGroup[] {
  if (color === null) return colors;
  if (!colors.some((one) => one.color === color)) {
    // `setColors` gives it another id if this one is taken.
    return [...colors, { id: colorGroupId(color), color, strips: [strip] }];
  }
  return colors.map((one) =>
    one.color === color ? { ...one, strips: one.strips.toSpliced(at ?? one.strips.length, 0, strip) } : one,
  );
}
