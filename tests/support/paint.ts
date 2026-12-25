import { defined, type HexColor, hexColor, type TileId } from '../../src/core/brand.ts';
import type { Design } from '../../src/core/model/design.ts';
import { paintStrip } from '../../src/core/trace/paint.ts';
import { type NamedStrip, namedStrips, recolorStrips } from '../../src/core/trace/recolor.ts';
import { traceDesign } from '../../src/core/trace/traceDesign.ts';
import { mustRun } from './commands.ts';

export const RED: HexColor = defined(hexColor('#F44336'), 'color');
export const BLUE: HexColor = defined(hexColor('#2196F3'), 'color');

export interface ShownStrip extends NamedStrip {
  readonly color: HexColor | null;
}

/** The strips as strip view shows them. */
export function shownStrips(design: Design): readonly ShownStrip[] {
  const traced = traceDesign(design);
  const colorOf = new Map(
    recolorStrips(design.colors, traced).flatMap(({ color, strips }) =>
      strips.map(({ group, strip }) => [`${group}/${strip}`, color.color]),
    ),
  );
  return traced
    .flatMap(namedStrips)
    .map((one) => ({ ...one, color: colorOf.get(`${one.group.group}/${one.strip.index}`) ?? null }));
}

/** What a click on a strip in strip view does. null takes its color off. */
export function clickStrip(
  design: Design,
  { group, strip }: NamedStrip,
  color: HexColor | null,
  newId: () => string,
): Design {
  const ref = { group: group.group, strip: strip.index };
  const colors = paintStrip(design.colors, traceDesign(design), ref, { color });
  return mustRun(design, { kind: 'setColors', colors }, newId);
}

/** The colors by strand, whichever strips they are in. A strand that a crop cuts can have several. */
export function colorsByStrand({ colors }: Design): ReadonlyMap<string, readonly HexColor[]> {
  const found = new Map<string, Set<HexColor>>();
  for (const { color, strips } of colors) {
    for (const strand of strips.flat()) {
      const key = strandName(strand.tile, strand.strand);
      found.set(key, (found.get(key) ?? new Set()).add(color));
    }
  }
  return new Map([...found].map(([key, own]) => [key, [...own].sort()]));
}

export const strandName = (tile: TileId, strand: number): string => `${tile}/${strand}`;
