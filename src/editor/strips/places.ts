import type { HexColor } from '../../core/brand.ts';
import type { PaintPlace } from '../../core/trace/paint.ts';
import type { ColorOfStrips, StripKey, StripView } from '../tracing/stripView.ts';

/** The colors as they are listed. The brush is there too, where it will be once a strip has its color. */
export const listedColors = (
  { colors }: Pick<StripView, 'colors'>,
  brush: HexColor | null,
): readonly ColorOfStrips[] =>
  colors.some(({ color }) => color === brush)
    ? colors
    : colors.toSpliced(-1, 0, { color: brush, strips: [] });

const rowOf = ({ strips }: Pick<ColorOfStrips, 'strips'>, strip: StripKey): number =>
  strips.findIndex(({ key }) => key === strip);

/** Where a strip is now. */
export function placeOf(cards: readonly ColorOfStrips[], strip: StripKey): PaintPlace | null {
  const card = cards.find((one) => rowOf(one, strip) >= 0);
  return card ? { color: card.color, at: rowOf(card, strip) } : null;
}

/**
 * Where a strip goes in a color if it is let go over it. `slot` counts the rows from the top, as if the strip was one of them
 * already. null if they aren't shown.
 */
export function placeIn(card: ColorOfStrips, strip: StripKey, slot: number | null): PaintPlace {
  const { color, strips } = card;
  const own = rowOf(card, strip);
  // Strips that aren't painted have an order of their own.
  if (color === null) return own >= 0 ? { color, at: own } : { color };
  if (slot === null) return { color };
  const others = own >= 0 ? strips.length - 1 : strips.length;
  return { color, at: Math.min(Math.max(slot, 0), others) };
}

/** All places that a strip can go to, from the top of the list to the bottom, for the arrow keys. */
export const allPlaces = (
  cards: readonly ColorOfStrips[],
  opened: ReadonlySet<HexColor | null>,
  strip: StripKey,
): readonly PaintPlace[] =>
  cards.flatMap((card) => {
    const { color, strips } = card;
    if (color === null || !opened.has(color)) return [placeIn(card, strip, null)];
    const slots = rowOf(card, strip) >= 0 ? strips.length : strips.length + 1;
    return Array.from({ length: slots }, (_, slot) => placeIn(card, strip, slot));
  });

export const isSamePlace = (a: PaintPlace, b: PaintPlace): boolean => a.color === b.color && a.at === b.at;

/** What a strip that someone drags changes about a color in the list. */
export interface CardDrag {
  /** One of its own that is held at the moment. It isn't shown there. */
  readonly lifted: StripKey | null;
  /** The strip would land before the row with this number, counted with the lifted one. null if no row shows that. */
  readonly landing: number | null;
  /** Letting go gives the strip this color, and no row shows that. */
  readonly isLit: boolean;
}

/** `to` is where the strip would go, or null if it goes back. The result is null if this color has nothing to do with it. */
export function dragIn(
  card: ColorOfStrips,
  isOpen: boolean,
  { strip, to }: { readonly strip: StripKey; readonly to: PaintPlace | null },
): CardDrag | null {
  const own = rowOf(card, strip);
  const isThere = own >= 0;
  const slot = to ? (to.color === card.color ? to.at : null) : isThere ? own : null;
  if (slot === null && !isThere) return null;
  const isLit = slot === undefined || (slot !== null && !isOpen);
  const landing = slot === null || isLit ? null : slot;
  return {
    lifted: isThere ? strip : null,
    landing: landing !== null && isThere && landing > own ? landing + 1 : landing,
    isLit,
  };
}
