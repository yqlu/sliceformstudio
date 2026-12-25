import type { GroupId, StripIndex } from '../brand.ts';
import { defined } from '../brand.ts';
import type { ColorGroup, StrandRef } from '../model/design.ts';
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
 * Goes through the colors in order, and through their strands. The strip that a strand is in now takes the
 * color if it has none yet. So a strip that was split keeps its color on every piece, and where strips were
 * joined the earlier color wins. Strips are listed in the order they were found. Colors with the same hex
 * value become one, and colors without strips go away.
 *
 * Colors refer to strands by position, so take out those of a tile whose motif changed before calling this.
 */
export function recolorStrips(
  colors: readonly ColorGroup[],
  traced: readonly TracedGroup[],
): readonly ColoredStrips[] {
  const stripOf = stripsByStrand(traced);
  const found = new Map<string, { readonly color: ColorGroup; readonly strips: FoundStrip[] }>();
  const taken = new Set<Strip>();
  for (const color of colors) {
    for (const strand of color.strips.flat()) {
      const strip = stripOf.get(strandKey(strand));
      if (!strip || taken.has(strip.strip)) continue;
      taken.add(strip.strip);
      const entry = found.get(color.color) ?? { color, strips: [] };
      found.set(color.color, entry);
      entry.strips.push(strip);
    }
  }
  return [...found.values()].map(({ color, strips }) => ({
    color: { ...color, strips: strips.map(({ strip, group }) => strandsOf(strip, group)) },
    strips: strips.map(({ strip, group }) => ({ group: group.group, strip: strip.index })),
  }));
}

interface FoundStrip {
  readonly group: TracedGroup;
  readonly strip: Strip;
}

const strandKey = ({ tile, strand }: StrandRef) => `${tile}/${strand}`;

/**
 * Legacy quirk: if a crop line cuts a strand into pieces that are in different strips, the strand only counts
 * for the last of them. Then a color can move to another strip, or get lost. To fix it, keep all of them.
 */
function stripsByStrand(traced: readonly TracedGroup[]): ReadonlyMap<string, FoundStrip> {
  return new Map(
    traced.flatMap((group) =>
      group.strips.flatMap((strip) =>
        strandsOf(strip, group).map((strand) => [strandKey(strand), { group, strip }] as const),
      ),
    ),
  );
}

/** The uncropped strands that a strip runs through, which is how colors name a strip. */
export const strandsOf = (strip: Strip, { strands }: TracedGroup): readonly StrandRef[] =>
  strip.path.map(({ strand: { tile, strand } }) => ({
    tile,
    strand: defined(strands.get(tile)?.[strand], 'strand').source,
  }));
