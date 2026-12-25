import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { cropRegion } from '../../src/core/crop/crop.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { validateDesign } from '../../src/core/model/validate.ts';
import { generateStrands } from '../../src/core/pattern/generate.ts';
import { type ImportError, importMeasured, importSlfm } from '../../src/core/slfm/importSlfm.ts';
import { recolorStrips } from '../../src/core/trace/recolor.ts';
import { idSource, openText } from '../support/compare.ts';
import { corpusText, recordedScenario } from '../support/recordings.ts';
import { traceAll } from '../support/trace.ts';

interface OpenedFile {
  readonly name: string;
  readonly text: string;
  readonly after: {
    readonly alert: string | null;
    readonly groups: readonly { readonly polygonIDs: readonly number[] }[];
  };
}
const { files } = recordedScenario<{ readonly files: readonly OpenedFile[] }>('open-errors');
const openFile = (text: string) => importSlfm(text, idSource());

describe('files that the legacy app has trouble with', () => {
  const tooOld = (version: unknown): ImportError => ({ kind: 'unsupportedVersion', version });
  /** null where the file opens. */
  const EXPECTED: Readonly<Record<string, ImportError | null>> = {
    'version 0.1': tooOld(0.1),
    'no version': tooOld(undefined),
    'version 0.4, newer than the app': null,
    'version as a string': tooOld('0.3'),
    'version is not a number': tooOld('beta'),
    'not JSON': { kind: 'notJson' },
    'cut off in the middle': { kind: 'notJson' },
    'empty file': { kind: 'notJson' },
    'an empty array': tooOld(undefined),
    'an empty object': tooOld(undefined),
    null: tooOld(undefined),
    'a number': tooOld(undefined),
    'only a version': { kind: 'malformed', path: 'palette' },
    'no canvasTransform': { kind: 'malformed', path: 'canvasTransform' },
    'no palette': { kind: 'malformed', path: 'palette' },
    'no polylist': { kind: 'malformed', path: 'polylist' },
    'a tile without a definition': { kind: 'missingTileDef' },
    'nothing but the required keys, all empty': null,
  };

  test('are all in the list', () => {
    expect(files.map(({ name }) => name)).toEqual(Object.keys(EXPECTED));
  });

  test.each(files)('$name', ({ name, text, after }) => {
    const opened = openFile(text);
    const error = EXPECTED[name];
    if (error) {
      expect(opened).toEqual({ ok: false, error });
      return;
    }
    if (!opened.ok) throw new Error('Refused');
    const { groups } = opened.value;
    expect(groups.map(({ tiles }) => tiles.length)).toEqual(
      after.groups.map(({ polygonIDs }) => polygonIDs.length),
    );
  });

  test('are refused where the legacy app shows a message, and in two more cases', () => {
    // The app never wrote a version as a string, and a file without polylist opens there as an empty canvas.
    const stricter = files.filter(({ text, after }) => !openFile(text).ok && after.alert === null);
    expect(stricter.map(({ name }) => name)).toEqual(['version as a string', 'no polylist']);
    const looser = files.filter(({ text, after }) => openFile(text).ok && after.alert !== null);
    expect(looser).toEqual([]);
  });
});

/** A file with one hexagon and one square definition, both placed, and with other ids for the definitions. */
function withDefinitionIds(first: number | null, second: number | null): string {
  const file = JSON.parse(corpusText('starter/6434'));
  const [a, b] = [defined(file.palette[0], 'definition'), defined(file.palette[1], 'definition')];
  const ids = new Map([
    [a.polygonID, first],
    [b.polygonID, second],
  ]);
  file.palette = [
    { ...a, polygonID: first },
    { ...b, polygonID: second },
  ];
  const [group] = file.polylist;
  const tiles = group.tiles.filter((tile: { polygonID: number }) => ids.has(tile.polygonID));
  const renamed = tiles.map((tile: { polygonID: number }) => ({
    ...tile,
    polygonID: ids.get(tile.polygonID),
  }));
  return JSON.stringify({ ...file, polylist: [{ ...group, tiles: renamed, joinedEdges: [] }] });
}

describe('definition ids', () => {
  test('can be null, as in files begun by opening one with an empty palette', () => {
    const { design } = openText(withDefinitionIds(null, 7));
    const used = new Set(design.groups.flatMap(({ tiles }) => tiles.map((tile) => tile.def)));
    expect(used).toEqual(new Set(design.palette.map((def) => def.id)));
    expect(validateDesign(design)).toEqual([]);
  });

  test('that are used twice mean the first definition', () => {
    const { design } = openText(withDefinitionIds(3, 3));
    expect(design.palette).toHaveLength(2);
    const used = new Set(design.groups.flatMap(({ tiles }) => tiles.map((tile) => tile.def)));
    expect([...used]).toEqual([design.palette[0]?.id]);
  });
});

test('a damaged file is refused or gives a design that everything else can work with', async () => {
  const names = [
    'starter/hexagons',
    'extra/optimize_example',
    'old/5star_infer_v02',
    'gallery/foliage_colored',
  ];
  const texts = new Map(names.map((name) => [name, corpusText(name)]));
  // Where to go from the top of the file, and the JSON to put there.
  const damage = fc.record({
    steps: fc.array(fc.nat(1000), { minLength: 1, maxLength: 9 }),
    json: fc.constantFrom(
      ...['null', '0', '-1', '0.5', '5', '1e300', '""', '"x"', '"3"', 'true', '[]', '{}', '[[0,1]]'],
    ),
  });
  let opened = 0;
  await fc.assert(
    fc.property(fc.constantFrom(...names), fc.array(damage, { minLength: 1, maxLength: 2 }), (name, all) => {
      const file = JSON.parse(defined(texts.get(name), 'text'));
      for (const { steps, json } of all) {
        let at = file;
        steps.forEach((step, i) => {
          // The version decides what is read at all, so leave it alone.
          const keys = Object.keys(at).filter((key) => key !== 'version');
          const key = keys[step % keys.length];
          if (key === undefined) return;
          const next = at[key];
          if (i < steps.length - 1 && typeof next === 'object' && next !== null) at = next;
          else at[key] = JSON.parse(json);
        });
      }
      const text = JSON.stringify(file);
      const [exact, measured] = [openFile(text), importMeasured(text, idSource())];
      expect(exact.ok).toBe(measured.ok);
      if (!exact.ok || !measured.ok) return;
      opened++;
      const { design, storedStrands } = measured.value;
      recolorStrips(design.colors, traceAll(design, storedStrands));
      for (const either of [design, exact.value]) {
        expect(validateDesign(either)).toEqual([]);
        cropRegion(indexDesign(either));
        const generated = new Map(either.palette.map((def) => [def.id, generateStrands(def)]));
        recolorStrips(either.colors, traceAll(either, generated));
      }
    }),
    { numRuns: 400, seed: 1 },
  );
  expect(opened).toBeGreaterThan(100);
});
