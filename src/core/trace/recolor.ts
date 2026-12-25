import { defined, type GroupId, type StripIndex } from '../brand.ts';
import { distance } from '../geometry/vector.ts';
import { changeStrips } from '../model/colors.ts';
import type { ColorGroup, PaintedStrand, StrandPart, StrandRef } from '../model/design.ts';
import type { Strand } from '../pattern/strand.ts';
import { PAINTED, SAME } from '../tolerances.ts';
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
 * A strip takes the color that covers most of its length, or the earlier one if two are equal.
 * So a strip that was split keeps its color on every piece, and an unpainted strip stays unpainted even if a
 * crop line cut it from a painted strand. In each color, strips are listed in the order in which their strands
 * were painted. Colors without strips go away.
 */
export function recolorStrips(
  colors: readonly ColorGroup[],
  traced: readonly TracedGroup[],
): readonly ColoredStrips[] {
  const strips = traced.flatMap(namedStrips);
  const colorAt = colorsAt(colors);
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

/** The painted strips that a crop hides. recolorStrips leaves them out, so they have to be added when its result is saved. */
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
  /** px, for each of the strands, or the part of it that is left. */
  readonly lengths: readonly number[];
}

export const isSameStrip = (a: StripRef, b: StripRef): boolean => a.group === b.group && a.strip === b.strip;

export const namedStrips = (group: TracedGroup): readonly NamedStrip[] =>
  group.strips.map((strip) => ({
    group,
    strip,
    strands: strandsOf(strip, group),
    lengths: strip.path.map(({ strand: { tile, strand } }) =>
      lengthOf(defined(group.strands.get(tile)?.[strand], 'strand')),
    ),
  }));

const lengthOf = ({ vertices }: Pick<Strand, 'vertices'>): number =>
  vertices.slice(1).reduce((sum, to, i) => sum + distance(defined(vertices[i], 'vertex'), to), 0);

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

const colorsAt = (colors: readonly ColorGroup[]) =>
  byStrand(
    colors.flatMap((color) => inOnePiece(color.strips.flat()).map((strand) => ({ strand, of: color }))),
  );

/** Joins parts of a strand that touch. A crop that changes leaves many of them, and that must make no difference. */
function inOnePiece(painted: readonly PaintedStrand[]): readonly PaintedStrand[] {
  const parts = painted.filter(({ part }) => part);
  if (parts.length < 2) return painted;
  const joined: PaintedStrand[] = [];
  const sorted = parts.toSorted(
    (a, b) => compare(strandKey(a), strandKey(b)) || (a.part?.[0] ?? 0) - (b.part?.[0] ?? 0),
  );
  for (const next of sorted) {
    const last = joined.at(-1);
    const [from, to] = next.part ?? WHOLE;
    const [start, end] = last?.part ?? WHOLE;
    if (last && strandKey(last) === strandKey(next) && from <= end + PAINTED.touching) {
      joined[joined.length - 1] = { ...last, part: [start, Math.max(end, to)] };
    } else {
      joined.push(next);
    }
  }
  return [...painted.filter(({ part }) => !part), ...joined];
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The color that covers most of a strip. If several cover equally much, the first one in the list. */
export function mainColor(
  { strands, lengths }: Pick<NamedStrip, 'strands' | 'lengths'>,
  colors: readonly ColorGroup[],
  colorAt = colorsAt(colors),
): ColorGroup | null {
  const covered = new Map<ColorGroup, number>();
  strands.forEach((strand, i) => {
    const [from, to] = strand.part ?? WHOLE;
    const perPart = defined(lengths[i], 'length') / Math.max(to - from, 1e-9);
    for (const painted of colorAt(strand)) {
      const shared = overlap(strand, painted.strand);
      // Strands can have no length at all, and still be painted.
      if (shared > 0) covered.set(painted.of, (covered.get(painted.of) ?? 0) + shared * perPart);
    }
  });
  const most = Math.max(...covered.values());
  return colors.find((color) => (covered.get(color) ?? -Infinity) > most - SAME.end) ?? null;
}

const WHOLE: StrandPart = [0, 1];

/** How much of a strand two references to it have in common. */
function overlap({ part: a = WHOLE }: PaintedStrand, { part: b = WHOLE }: PaintedStrand): number {
  const shared = Math.min(a[1], b[1]) - Math.max(a[0], b[0]);
  return shared > PAINTED.sliver * Math.min(a[1] - a[0], b[1] - b[0]) ? shared : 0;
}
