import type { GroupId, StripIndex } from '../brand.ts';
import { defined } from '../brand.ts';
import { changeStrips } from '../model/colors.ts';
import type { ColorGroup, PaintedStrand, StrandRef } from '../model/design.ts';
import type { StrandPart } from '../pattern/strand.ts';
import type { Strip, TracedGroup } from './strip.ts';

export interface StripRef {
  readonly group: GroupId;
  readonly strip: StripIndex;
}

/** A color after a retrace, and the strips that have it now. `strips[i]` runs through `color.strips[i]`. */
export interface ColoredStrips {
  readonly color: ColorGroup;
  readonly strips: readonly StripRef[];
}

/**
 * Finds the strips that saved colors belong to, after the design changed and was traced again.
 *
 * A strip takes the color that most of it had before, counted in strands, or the earlier one if two are equal.
 * So a strip that was split keeps its color on every piece, and an unpainted strip stays unpainted even if a
 * crop line cut it from a painted strand. In each color, strips are listed in the order in which their strands
 * were painted. Colors without strips go away.
 */
export function recolorStrips(
  colors: readonly ColorGroup[],
  traced: readonly TracedGroup[],
): readonly ColoredStrips[] {
  const strips = traced.flatMap(namedStrips);
  const colorAt = byStrand(
    colors.flatMap((color) => color.strips.flat().map((strand) => ({ strand, of: color }))),
  );
  const colorOf = new Map(strips.map((strip) => [strip, mainColor(strip, colors, colorAt)]));

  const stripAt = byStrand(strips.flatMap((strip) => strip.strands.map((strand) => ({ strand, of: strip }))));
  return colors.flatMap((color): readonly ColoredStrips[] => {
    const found = color.strips.flat().flatMap((painted) =>
      stripAt(painted)
        .filter(({ strand, of }) => colorOf.get(of) === color && overlap(strand, painted) > 0)
        .map(({ of }) => of),
    );
    const own = [...new Set(found)];
    if (own.length === 0) return [];
    return [
      {
        color: { ...color, strips: own.map(({ strands }) => strands) },
        strips: own.map(({ group, strip }) => ({ group: group.group, strip: strip.index })),
      },
    ];
  });
}

/**
 * The painted strips that a crop hides altogether. recolorStrips leaves them out, so they have to be added when
 * its result is saved, or removing the crop would show that they lost their color.
 *
 * Both should be saved whenever strips are shown, not only after painting. Strands that were joined to a painted
 * strip have its color only on the screen until then, and lose it again if they are cut off or if the painted
 * strands go away with a new motif.
 */
export function hiddenColors(
  colors: readonly ColorGroup[],
  traced: readonly TracedGroup[],
): readonly ColorGroup[] {
  const shown = traced.flatMap(namedStrips).flatMap(({ strands }) => strands);
  const shownAt = byStrand(shown.map((strand) => ({ strand, of: strand })));
  const isShown = (painted: PaintedStrand) => shownAt(painted).some(({ of }) => overlap(of, painted) > 0);
  return changeStrips(colors, (strip) => (strip.some(isShown) ? [] : strip));
}

export interface NamedStrip {
  readonly group: TracedGroup;
  readonly strip: Strip;
  readonly strands: readonly PaintedStrand[];
}

export const namedStrips = (group: TracedGroup): readonly NamedStrip[] =>
  group.strips.map((strip) => ({ group, strip, strands: strandsOf(strip, group) }));

/** The uncropped strands that a strip runs through, which is how colors name a strip. */
export const strandsOf = (strip: Strip, { strands }: TracedGroup): readonly PaintedStrand[] =>
  strip.path.map(({ strand: { tile, strand } }) => {
    const { source, part } = defined(strands.get(tile)?.[strand], 'strand');
    return { tile, strand: source, ...(part ? { part } : {}) };
  });

export const strandKey = ({ tile, strand }: StrandRef): string => `${tile}/${strand}`;

interface OnStrand<T> {
  readonly strand: PaintedStrand;
  readonly of: T;
}

/** Looks up everything that is on a strand, whichever part of it. */
export function byStrand<T>(all: readonly OnStrand<T>[]): (strand: StrandRef) => readonly OnStrand<T>[] {
  const found = new Map<string, OnStrand<T>[]>();
  for (const one of all) {
    const key = strandKey(one.strand);
    const others = found.get(key);
    if (others) others.push(one);
    else found.set(key, [one]);
  }
  return (strand) => found.get(strandKey(strand)) ?? [];
}

function mainColor(
  { strands }: NamedStrip,
  colors: readonly ColorGroup[],
  colorAt: ReturnType<typeof byStrand<ColorGroup>>,
): ColorGroup | null {
  const shares = new Map<ColorGroup, number>();
  for (const strand of strands) {
    for (const painted of colorAt(strand)) {
      shares.set(painted.of, (shares.get(painted.of) ?? 0) + overlap(strand, painted.strand));
    }
  }
  let main: ColorGroup | null = null;
  let largest = 0;
  for (const color of colors) {
    const share = shares.get(color) ?? 0;
    // Equal shares can differ by rounding.
    if (share <= (main ? largest + 0.001 : 0)) continue;
    main = color;
    largest = share;
  }
  return main;
}

const WHOLE: StrandPart = [0, 1];

/**
 * How much of a strand two references to it have in common. Less than a tenth of the shorter one doesn't count:
 * pieces on both sides of a crop line touch, and overlap a little once a motif was edited.
 */
function overlap({ part: a = WHOLE }: PaintedStrand, { part: b = WHOLE }: PaintedStrand): number {
  const shared = Math.min(a[1], b[1]) - Math.max(a[0], b[0]);
  return shared > 0.1 * Math.min(a[1] - a[0], b[1] - b[0]) ? shared : 0;
}
