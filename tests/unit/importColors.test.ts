// Files name painted strips by strand numbers in the file's order. Generated strands come in another order, so
// opening a file has to renumber them. A mistake there paints the wrong strips.
import { describe, expect, test } from 'vitest';
import { colorGroupId, defined, hexColor } from '../../src/core/brand.ts';
import type { ColorGroup, Design } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import type { TileDef } from '../../src/core/model/tile.ts';
import { generateStrands } from '../../src/core/pattern/generate.ts';
import { recolorStrips, strandsOf } from '../../src/core/trace/recolor.ts';
import { openText } from '../support/compare.ts';
import { corpusText, DESIGNS, recordedDesign, recordedScenario, type XY } from '../support/recordings.ts';
import { traceAll } from '../support/trace.ts';

interface FileStrand {
  readonly start: { readonly coords: XY };
  readonly end: { readonly coords: XY };
  readonly internalVertices: readonly XY[];
}
interface File {
  readonly palette: readonly { readonly polygonID: number; readonly patterns: readonly FileStrand[] }[];
  readonly polylist: readonly { readonly tiles: readonly { readonly polygonID: number }[] }[];
  readonly colorMap?: readonly { readonly strips: readonly unknown[] }[];
}

/** For each strand in the file, its number now. Found by comparing lines, not with the importer's own code. */
function renumbering(patterns: readonly FileStrand[], def: TileDef): readonly number[] {
  const lines = generateStrands(def).map(({ vertices }) => vertices.map(({ x, y }): XY => [x, y]));
  const same = (a: readonly XY[], b: readonly XY[]) =>
    a.length === b.length &&
    a.every(([x, y], i) => Math.hypot(x - (b[i]?.[0] ?? NaN), y - (b[i]?.[1] ?? NaN)) < 0.05);
  const numbers = patterns.map(({ start, internalVertices, end }) => {
    const line = [start.coords, ...internalVertices, end.coords];
    const matches = lines.flatMap((other, i) =>
      same(line, other) || same(line.toReversed(), other) ? [i] : [],
    );
    expect(matches).toHaveLength(1);
    return defined(matches[0], 'match');
  });
  expect(new Set(numbers).size).toBe(lines.length);
  return numbers;
}

/**
 * Turns [tile, strand] as the recordings number them into the names that `stripKeys` uses. Tiles with strands
 * of their own keep the numbers they have in the file.
 */
function namesIn(
  text: string,
  design: Design,
  hasOwnStrands: (group: number, tile: number) => boolean = () => false,
) {
  const file: File = JSON.parse(text);
  const numbers = new Map(
    file.palette.map(({ polygonID, patterns }, i) => [
      polygonID,
      renumbering(patterns, defined(design.palette[i], 'definition')),
    ]),
  );
  return (group: number, strands: readonly XY[]): string =>
    keyOf(
      strands.map(([tile, strand]) => {
        if (hasOwnStrands(group, tile)) return `${group}/${tile}/${strand}`;
        const { polygonID } = defined(file.polylist[group]?.tiles[tile], 'tile');
        return `${group}/${tile}/${defined(numbers.get(polygonID)?.[strand], 'strand')}`;
      }),
    );
}
/** A cropped strip can run through the same strand twice. */
const keyOf = (names: readonly string[]) => [...new Set(names)].sort().join(' ');

function stripKeys(design: Design, { strips }: ColorGroup): readonly string[] {
  const index = indexDesign(design);
  const groups = design.groups.map((group) => group.id);
  return strips.map((refs) =>
    keyOf(
      refs.map(({ tile, strand }) => {
        const placed = index.tile(tile);
        return `${groups.indexOf(placed.group.id)}/${placed.position}/${strand}`;
      }),
    ),
  );
}

/** The strips and colors as the app finds them, which only has the strands that the motifs make. */
function tracedAsInApp(design: Design) {
  const strands = new Map(design.palette.map((def) => [def.id, generateStrands(def)]));
  const traced = traceAll(design, strands);
  const colorless = { id: colorGroupId('any'), color: defined(hexColor('#000'), 'color'), name: 'any' };
  return {
    strips: traced.map((group) =>
      stripKeys(design, { ...colorless, strips: group.strips.map((strip) => strandsOf(strip, group)) }),
    ),
    colors: recolorStrips(design.colors, traced).map(({ color }) => ({
      color: color.color,
      strips: stripKeys(design, color),
    })),
  };
}

describe('strips traced through generated strands instead of those in the file', () => {
  test.each(DESIGNS)('%s has the recorded strips and colours', (name) => {
    const text = corpusText(name);
    const { design } = openText(text);
    const { traced, inferred } = recordedDesign(name);
    const nameOf = namesIn(text, design, (group, tile) => Boolean(inferred?.[group]?.[tile]));
    const recorded = traced.groups.map((strips, group) =>
      strips.map(({ path }) =>
        nameOf(
          group,
          path.map(({ tile, source }): XY => [tile, source]),
        ),
      ),
    );
    const { strips, colors } = tracedAsInApp(design);
    // Strips are numbered in the order of the strands, so only the numbers may differ.
    expect(strips.map((group) => group.toSorted())).toEqual(recorded.map((group) => group.toSorted()));
    expect(colors).toEqual(
      traced.colors.map(({ hex, strips: painted }) => ({
        color: hex,
        strips: painted.map(([group, strip]) => defined(recorded[group]?.[strip], 'strip')),
      })),
    );
  });
});

const isPainted = (name: string): boolean =>
  (JSON.parse(corpusText(name)) as File).colorMap?.some(({ strips }) => strips.length > 0) ?? false;
const PAINTED = DESIGNS.filter(isPainted);
/** Its crop is lost, because its points no longer lie on a corner. So its strips are longer than when saved. */
const LOST_ITS_CROP = 'old/double7_stale_crop';

test('there are 26 painted designs', () => {
  expect(PAINTED).toHaveLength(26);
});

describe.each(PAINTED)('%s', (name) => {
  const text = corpusText(name);
  const { design } = openText(text);
  const { traced } = recordedDesign(name);
  const nameOf = namesIn(text, design);
  const recorded = traced.colors.map(({ hex, name: label, strips }) => ({
    color: hex,
    name: label,
    strips: strips.map(([group, strip]) => {
      const { path } = defined(traced.groups[group]?.[strip], 'strip');
      return nameOf(
        group,
        path.map(({ tile, source }): XY => [tile, source]),
      );
    }),
  }));

  test('has the recorded colours', () => {
    const wanted = recorded.map(({ color, name: label }) => ({
      color,
      // Purple is #9C27B0 now, so the legacy app no longer knows the name of the older one. The file does.
      name: color === '#9C26B0' ? 'Purple' : label,
    }));
    expect(design.colors.map(({ color, name: label }) => ({ color, name: label }))).toEqual(wanted);
  });

  test('names the strands of the recorded strips', () => {
    design.colors.forEach((color, c) => {
      const mine = stripKeys(design, color);
      const wanted = defined(recorded[c], 'colour').strips;
      if (name !== LOST_ITS_CROP) {
        expect(mine.toSorted()).toEqual(wanted.toSorted());
        return;
      }
      const whole = wanted.map((strip) => new Set(strip.split(' ')));
      const found = mine.map((piece) =>
        whole.findIndex((strip) => piece.split(' ').every((s) => strip.has(s))),
      );
      expect(found).not.toContain(-1);
      expect(new Set(found).size).toBe(wanted.length);
    });
  });
});

test('altair_colored would be painted wrongly without renumbering', () => {
  const text = corpusText('extra/altair_colored');
  const { design } = openText(text);
  const numbers = (JSON.parse(text) as File).palette.map(({ patterns }, i) =>
    renumbering(patterns, defined(design.palette[i], 'definition')),
  );
  expect(numbers.flat()).toHaveLength(30);
  expect(numbers.flatMap((now) => now.filter((strand, before) => strand !== before))).toHaveLength(12);
  expect(design.colors.map(({ color, strips }) => [color, strips.length])).toEqual([['#F44336', 56]]);
});

test('royalty_colored has the strips that were painted', () => {
  const { design } = openText(corpusText('gallery/royalty_colored'));
  expect(design.colors.map(({ color, strips }) => [color, strips.length])).toEqual([
    ['#F44336', 16],
    ['#2196F3', 16],
    ['#FFC107', 12],
  ]);
});

interface PaintStep {
  readonly do: { readonly kind: string };
  readonly after?: {
    readonly file?: string;
    /** [group][strip], each a list of [tile, strand]. */
    readonly strips?: readonly (readonly (readonly XY[])[])[];
    readonly colors?: readonly {
      readonly hex: string;
      readonly name: string;
      readonly strips: readonly XY[];
    }[];
  };
}
type PaintRecording = Readonly<Record<string, { readonly steps: readonly PaintStep[] }>>;

/** Files that the legacy app saved right after painting, with the strips and colours it showed then. */
const saved = ['paint', 'paint-crop'].flatMap((recording) =>
  Object.entries(recordedScenario<PaintRecording>(recording)).flatMap(([session, { steps }]) =>
    steps.flatMap((step, i) => {
      if (step.after?.file === undefined) return [];
      const before = steps.slice(0, i);
      const strips = defined(before.findLast((s) => s.after?.strips)?.after?.strips, 'strips');
      const colors = defined(before.findLast((s) => s.after?.colors)?.after?.colors, 'colours');
      return [{ about: `${recording} ${session}, step ${i}`, text: step.after.file, strips, colors }];
    }),
  ),
);

test('there are 6 files saved after painting', () => {
  expect(saved).toHaveLength(6);
});

/** Here a color was changed to one that another group had already, and the legacy app kept both groups. */
const SAME_COLOR_TWICE = 'paint sidebar, step 20';

test.each(saved)('$about', ({ about, text, strips, colors }) => {
  const { design } = openText(text);
  const nameOf = namesIn(text, design);
  const wanted = colors.map(({ hex, name, strips: painted }) => ({
    color: hex,
    name,
    strips: painted.map(([group, strip]) => nameOf(group, defined(strips[group]?.[strip], 'strip'))),
  }));
  if (about === SAME_COLOR_TWICE) {
    const [first, , again] = wanted;
    expect(again?.color).toBe(first?.color);
    first?.strips.push(...(wanted.pop()?.strips ?? []));
  }
  expect(
    design.colors.map((color) => ({
      color: color.color,
      name: color.name,
      strips: stripKeys(design, color),
    })),
  ).toEqual(wanted);
});

test.each(saved.filter(({ about }) => about.startsWith('paint-crop')))(
  '$about: opening the file paints the same strips again',
  ({ text, strips, colors }) => {
    // In two of these designs a crop line cuts strands into pieces of different strips, but files name whole
    // strands. Only the pieces that were painted may have a color.
    const { design } = openText(text);
    const nameOf = namesIn(text, design);
    const wanted = colors.map(({ hex, strips: painted }) => ({
      color: hex,
      strips: painted.map(([group, strip]) => nameOf(group, defined(strips[group]?.[strip], 'strip'))),
    }));
    expect(tracedAsInApp(design).colors).toEqual(wanted);
  },
);
