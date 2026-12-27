import { readFileSync } from 'node:fs';
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { z } from 'zod';
import { defined, degrees, edgeIndex } from '../../src/core/brand.ts';
import type { Command } from '../../src/core/commands/command.ts';
import { FILE_VERSION } from '../../src/core/file/compactText.ts';
import { layOut } from '../../src/core/file/layout.ts';
import { type OpenError, openDesign } from '../../src/core/file/openDesign.ts';
import { saveDesign } from '../../src/core/file/saveDesign.ts';
import { designSchema } from '../../src/core/file/schema.ts';
import { compose, identity, scaling, translation } from '../../src/core/geometry/space.ts';
import { type Design, EMPTY_DESIGN } from '../../src/core/model/design.ts';
import { isDrawn, type Motif } from '../../src/core/model/tile.ts';
import { validateDesign } from '../../src/core/model/validate.ts';
import { importSlfm } from '../../src/core/slfm/importSlfm.ts';
import { recolorStrips } from '../../src/core/trace/recolor.ts';
import { groupAt, mustRun, tileAt } from '../support/commands.ts';
import { idSource, openExact } from '../support/compare.ts';
import { generateStrands } from '../support/drawn.ts';
import { corpusText } from '../support/recordings.ts';
import { expectSameAfterSaving, openSaved, savedText } from '../support/savedFile.ts';
import { generatedStrands, traceAll } from '../support/trace.ts';

/** Has every field and every variant that a file can have. Once version 1.0 is out, it must never change. */
const VERSION_1 = readFileSync(new URL('../files/version-1.slfm', import.meta.url), 'utf8');
const VIEW = compose(translation<'screen'>(-40, 12.5), scaling<'canvas', 'screen'>(1.25));

/** The names of all fields, and all words that tell variants apart, as "kind: star". */
function vocabularyOf(text: string): readonly string[] {
  const words = new Set<string>();
  JSON.parse(text, (key, value) => {
    if (Number.isNaN(Number(key))) words.add(key);
    if (key === 'kind' || key === 'symmetry') words.add(`${key}: ${value}`);
    return value;
  });
  return [...words].sort();
}
/** What there would be in a file with everything that the schema allows. */
function vocabularyOfSchema(): readonly string[] {
  const words = new Set<string>();
  JSON.stringify(z.toJSONSchema(designSchema, { io: 'input' }), (key, value) => {
    if (key !== 'properties') return value;
    for (const [name, field] of Object.entries<{ const?: string; enum?: readonly string[] }>(value)) {
      words.add(name);
      for (const word of field.const ? [field.const] : (field.enum ?? [])) words.add(`${name}: ${word}`);
    }
    return value;
  });
  return [...words].sort();
}

describe('a file of the current version', () => {
  test('opens, and is still written the same way', () => {
    const design = openSaved(VERSION_1);
    expect(design.groups.map(({ kind, tiles }) => [kind, tiles.length])).toEqual([
      ['exact', 3],
      ['measured', 2],
      ['measured', 1],
    ]);
    expect(saveDesign(design, VIEW)).toBe(VERSION_1);
  });

  test('paints the same strands, because motifs still list theirs in the same order', () => {
    const strands = openSaved(VERSION_1)
      .palette.filter(isDrawn)
      .map((def) => [
        def.motif.kind,
        generateStrands(def)
          .map(({ start, end }) => `${start.edge}-${end.edge}`)
          .join(' '),
      ]);
    expect(strands).toEqual([
      ['star', '0-1 1-2 2-3 3-0'],
      ['hankin', '0-3 2-3 1-2 0-1'],
      ['custom', '0-1 2-3 4-5 1-4 2-5'],
      ['rosette', '0-3 1-4 2-5 3-6 4-7 5-8 6-9 7-0 8-1 9-2'],
      ['extendedRosette', '0-4 1-5 2-6 3-7 4-8 5-9 6-10 7-11 8-0 9-1 10-2 11-3'],
      ['none', ''],
    ]);
  });

  test('has all fields and variants. New ones need a new version, see docs/file-format.md', () => {
    expect(FILE_VERSION).toBe('1.0');
    // These two are for files only.
    const besides = ['version', 'view'];
    const words = vocabularyOf(VERSION_1).filter((word) => !besides.includes(word));
    expect(words).toEqual(vocabularyOfSchema());
  });
});

describe('saving', () => {
  test('gives the same text for the same design, whatever its ids and the order of its fields are', () => {
    const design = openExact('gallery/brimstone_colored');
    const text = savedText(design);
    const other = openDesign(text, idSource('other'));
    const reversed = <T>(value: T): T => {
      if (typeof value !== 'object' || value === null) return value;
      if (Array.isArray(value)) return value.map(reversed) as T;
      return Object.fromEntries(
        Object.entries(value)
          .toReversed()
          .map(([key, field]) => [key, reversed(field)]),
      ) as T;
    };
    expect(other.ok && other.value).not.toEqual(design);
    expect(other.ok && savedText(reversed(other.value))).toBe(text);
  });

  test('changes few lines when little changes in the design', () => {
    const before = openExact('gallery/brimstone_colored');
    const [first, second] = before.palette;
    const def = defined(first, 'definition').id;
    const lines = (design: Design) => savedText(design).split('\n');
    /** Lines that are gone after a command, and new ones. */
    const difference = (command: Command) => {
      const [old, now] = [lines(before), lines(mustRun(before, command, idSource('new')))];
      const count = (some: readonly string[], others: readonly string[]) => {
        const known = new Set(others);
        return some.filter((line) => !known.has(line)).length;
      };
      return [count(old, now), count(now, old)];
    };
    const toCanvas = translation<'group', 'canvas'>(5, 5);
    expect(difference({ kind: 'transformGroup', group: groupAt(before, 0), toCanvas })).toEqual([1, 1]);
    expect(difference({ kind: 'setSettings', settings: { thickness: 7 } })).toEqual([1, 1]);
    const motif: Motif = { kind: 'hankin', angle: degrees(31), offset: 0 };
    expect(difference({ kind: 'setMotifs', motifs: [{ def, motif }] })).toEqual([1, 1]);
    // Added at the end, so only the line before it gets a comma.
    expect(difference({ kind: 'addTileDef', def: defined(second, 'definition') })[0]).toBeLessThan(2);
    expect(difference({ kind: 'placeTile', def, at: toCanvas })[0]).toBeLessThan(2);
  });

  test('leaves the lines of all other tiles alone if one is gone', () => {
    const design = openExact('gallery/strata');
    const [group] = design.groups;
    if (group?.kind !== 'exact') throw new Error('Strata has exact positions');
    const without = { ...design, groups: [{ ...group, tiles: group.tiles.toSpliced(3, 1) }] };
    const [before, after] = [design, without].map((it) => savedText(it).split('\n'));
    expect(before).toHaveLength((after?.length ?? 0) + 1);
    expect(before).toEqual(expect.arrayContaining(after ?? []));
  });

  test('works even if something is wrong with the design', () => {
    const design = openExact('starter/hexagons');
    const text = savedText({ ...design, settings: { ...design.settings, extension: Number.NaN } });
    expect(openDesign(text, idSource())).toEqual({ ok: false, error: at('settings.extension') });
    expect(JSON.parse(text).groups[0].tiles).toHaveLength(7);
  });

  test('an empty design is possible', () => {
    expect(expectSameAfterSaving(EMPTY_DESIGN)).toEqual(EMPTY_DESIGN);
  });
});

describe('opening', () => {
  const open = (text: string) => openDesign(text, idSource());

  test('older files is up to the importer', () => {
    for (const name of ['gallery/strata', 'old/5star_infer_v02']) {
      expect(open(corpusText(name))).toEqual(importSlfm(corpusText(name), idSource()));
    }
    for (const text of [
      '',
      '{',
      '[]',
      '{"version":0.1}',
      '{"version":"1"}',
      '{"version":0.3}',
      '{}',
      'null',
    ]) {
      const opened = open(text);
      expect(opened.ok, text).toBe(false);
      expect(opened, text).toEqual(importSlfm(text, idSource()));
    }
  });

  test.each([2, 1.1, 17, '1.1', '1.1-beta', '12.0'])('a file of version %s needs a newer app', (version) => {
    const text = JSON.stringify({ ...JSON.parse(VERSION_1), version });
    expect(open(text)).toEqual({ ok: false, error: { kind: 'newerVersion', version } });
    expect(open(JSON.stringify({ version }))).toEqual({
      ok: false,
      error: { kind: 'newerVersion', version },
    });
  });

  test('the very first files of this app are refused, because their ids can mean other tiles now', () => {
    const text = JSON.stringify({ ...JSON.parse(VERSION_1), version: 1 });
    expect(open(text)).toEqual({ ok: false, error: { kind: 'earlierBeta' } });
  });

  test('the last files of the beta open, because they are the same as those of version 1.0', () => {
    const beta = VERSION_1.replace('"1.0"', '"1.0-beta"');
    expect(beta).not.toBe(VERSION_1);
    expect(saveDesign(openSaved(beta), VIEW)).toBe(VERSION_1);
  });

  test('files from earlier in the beta are refused, because they had other fields', () => {
    const { links: _, ...earlier } = { ...JSON.parse(VERSION_1), version: '1.0-beta' };
    expect(open(JSON.stringify(earlier))).toEqual({ ok: false, error: { kind: 'earlierBeta' } });
  });

  // biome-ignore lint/suspicious/noExplicitAny: it is about files that have anything in them
  type Json = any;
  const changed = (change: (file: Json) => void): string => {
    const file: Json = JSON.parse(VERSION_1);
    change(file);
    return JSON.stringify(file);
  };

  test.each<[string, (file: Json) => void, OpenError]>([
    ['no palette', (f) => delete f.palette, at('palette')],
    [
      'a kind of motif that does not exist',
      (f) => (f.palette[0].motif.kind = 'moon'),
      at('palette.0.motif.kind'),
    ],
    ['a word for a number', (f) => (f.settings.thickness = 'thick'), at('settings.thickness')],
    ['nothing for a number', (f) => (f.groups[1].toCanvas.e = null), at('groups.1.toCanvas.e')],
    [
      'a polygon with two sides',
      (f) => f.palette[2].shape.vertices.splice(2),
      at('palette.2.shape.vertices'),
    ],
    ['far too many sides', (f) => (f.palette[0].shape.sides = 2 ** 31), at('palette.0.shape.sides')],
    ['half an edge', (f) => (f.links[0].a.edge = 0.5), at('links.0.a.edge')],
    [
      'a crop corner without a height',
      (f) => delete f.groups[1].crop.corners[1].y,
      at('groups.1.crop.corners.1.y'),
    ],
    ['a ring that is too large', (f) => (f.groups[0].ring.order = 9999), at('groups.0.ring')],
    ['a turn too far', (f) => (f.groups[0].tiles[1].rotation = 20), at('groups.0.tiles.1.rotation')],
    [
      'too few numbers for a place',
      (f) => f.groups[0].tiles[1].vertex0.pop(),
      at('groups.0.tiles.1.vertex0'),
    ],
    ['a color without a number', (f) => (f.colors[0].color = 'orange'), at('colors.0.color')],
    ['a place out of reach', (f) => (f.groups[1].toCanvas.e = 1e17), at('groups.1.toCanvas.e')],
    ['a flattened tile', (f) => (f.groups[1].tiles[0].toGroup.a = 0), at('groups.1.tiles.0.toGroup')],
    ['paint with half a part', (f) => f.colors[0].strips[1][0].pop(), at('colors.0.strips.1.0.2')],
    [
      'paint in the first format',
      (f) => (f.colors[0].strips[0][0] = { tile: '0.0', strand: 1 }),
      at('colors.0.strips.0.0'),
    ],
    ['a flattened group', (f) => (f.groups[1].toCanvas.d = 0), at('groups.1.toCanvas')],
  ])('a file with %s names the place', (_, damage, error) => {
    expect(open(changed(damage))).toEqual({ ok: false, error });
  });

  test.each<[string, (file: Json) => void, string]>([
    [
      'a tile without a definition',
      (f) => (f.groups[0].tiles[0].def = '9'),
      'Tile 0.0 uses missing definition 9',
    ],
    [
      'two groups of one color',
      (f) => (f.colors[1].color = '#ff9800'),
      'There are several groups with the color #FF9800',
    ],
    // For all other problems, see validate.test.ts and exactGroup.test.ts.
  ])('a file with %s says what does not fit', (_, damage, problem) => {
    const opened = open(changed(damage));
    expect(opened).toEqual({
      ok: false,
      error: { kind: 'inconsistent', problems: expect.arrayContaining([problem]) },
    });
  });

  test('works with a byte order mark and Windows line endings', () => {
    const windows = (text: string) => `\uFEFF${text.replaceAll('\n', '\r\n')}`;
    expect(saveDesign(openSaved(windows(VERSION_1)), VIEW)).toBe(VERSION_1);
    const old = corpusText('starter/hexagons');
    expect(open(windows(old))).toEqual(open(old));
  });

  test('finds what is wrong with an old file before it is saved as a new one', () => {
    const file = JSON.parse(corpusText('starter/hexagons'));
    file.polylist[0].tiles[2].transform[0][2] = 1e300;
    expect(importSlfm(JSON.stringify(file), idSource()).ok).toBe(true);
    // Its edges are far away from those that they are joined to, so they count as linked and the tile as a group of its own.
    const path = 'groups.1.toCanvas.e';
    expect(open(JSON.stringify(file))).toEqual({ ok: false, error: { kind: 'malformed', path } });
  });

  describe('a file with very long lists', () => {
    const MANY = 200_000;

    test('and a mistake in every item is refused', () => {
      const tile = { def: '0', rotation: 0, vertex0: [0, 0, 0, 0, 0, 0, 0, 0] };
      const tiles = changed((f) => (f.groups[0].tiles = Array(MANY).fill({ ...tile, def: 5 })));
      expect(open(tiles)).toEqual({ ok: false, error: at('') });
      // Each of these has four sides that run along others.
      const stacked = open(changed((f) => (f.groups[0].tiles = Array(MANY / 4).fill(tile))));
      expect(!stacked.ok && stacked.error).toMatchObject({ kind: 'inconsistent' });
      const old = JSON.parse(corpusText('starter/hexagons'));
      old.polylist[0].tiles = Array(MANY).fill(0);
      expect(open(JSON.stringify(old))).toEqual({ ok: false, error: { kind: 'malformed', path: '' } });
    });

    test('opens in a moment if it is sound', { timeout: 10_000 }, () => {
      const colors = Array.from({ length: MANY }, (_, i) => ({
        color: `#${i.toString(16).padStart(6, '0')}`,
        name: '',
        strips: [],
      }));
      // Colors without strips go away.
      expect(openSaved(changed((f) => Object.assign(f, { colors }))).colors).toEqual([]);
    });
  });

  test('ignores fields that it does not know, and saves without them', () => {
    const text = changed((file) => {
      file.author = 'someone';
      file.groups[0].tiles[0].note = 'in the middle';
      file.palette[0].motif.width = 3;
    });
    expect(saveDesign(openSaved(text), VIEW)).toBe(VERSION_1);
  });

  test.each<[string, (file: Json) => void]>([
    ['shows nothing', (f) => (f.view.a = 0)],
    ['isn’t there', (f) => delete f.view],
  ])('doesn’t mind a view that %s', (_, damage) => {
    expect(saveDesign(openSaved(changed(damage)), VIEW)).toBe(VERSION_1);
  });

  test('keeps settings within what the sliders offer', () => {
    const design = openSaved(
      changed((file) => Object.assign(file.settings, { thickness: -4, stripHeight: 1e9 })),
    );
    expect(design.settings).toMatchObject({ thickness: 0, stripHeight: 50 });
  });

  test('gives everything an id that is not used again', () => {
    const newId = idSource();
    const opened = openDesign(VERSION_1, newId);
    if (!opened.ok) throw new Error(JSON.stringify(opened.error));
    let design = opened.value;
    const def = defined(design.palette[0], 'definition').id;
    // Each of them runs validateDesign.
    design = mustRun(design, { kind: 'placeTile', def, at: identity() }, newId);
    design = mustRun(design, { kind: 'copyGroup', group: groupAt(design, 0) }, newId);
    design = mustRun(design, { kind: 'duplicateTileDef', def }, newId);
    const fixed = { tile: tileAt(design, 2, 0).id, edge: edgeIndex(0, 4) };
    design = mustRun(design, { kind: 'joinEdges', fixed, moving: { def, edge: edgeIndex(0, 4) } }, newId);
    expectSameAfterSaving(design);
  });

  test('ignores ids, because everything is named by its place', () => {
    const text = changed((file) => {
      file.palette[4].id = 'the big one';
      file.groups[1].tiles[0].id = '0.0';
    });
    expect(openSaved(text)).toEqual(openSaved(VERSION_1));
  });
});

function at(path: string): OpenError {
  return { kind: 'malformed', path };
}

test('any JSON is the same after laying it out', async () => {
  await fc.assert(
    fc.property(fc.jsonValue({ maxDepth: 6 }), (value) => {
      const text = JSON.stringify(value);
      expect(JSON.stringify(JSON.parse(layOut(value)))).toBe(text);
    }),
    { numRuns: 500 },
  );
});

test('a damaged file is refused or gives a design that everything else can work with', async () => {
  const texts = [
    VERSION_1,
    ...[
      'starter/hexagons',
      'starter/57',
      'gallery/foliage_colored',
      'old/mandala_cropped',
      'old/5star_infer_v02',
    ].map((name) => savedText(openExact(name))),
  ];
  const values = [
    'null',
    '0',
    '-1',
    '0.5',
    '5',
    '7',
    '1e300',
    '""',
    '"x"',
    '"0"',
    '"0.1"',
    '"exact"',
    '"none"',
  ];
  // Where to go from the top of the file, and what to do there.
  const damage = fc.record({
    steps: fc.array(fc.nat(1000), { minLength: 1, maxLength: 9 }),
    action: fc.oneof(
      {
        arbitrary: fc.constantFrom(...values, 'true', '[]', '{}', '[[0,1]]', '["0.0",1]', '["0.0",0,0.5]'),
        weight: 3,
      },
      { arbitrary: fc.constantFrom('remove', 'repeat', 'move'), weight: 1 },
      { arbitrary: fc.constant('change'), weight: 4 },
    ),
  });
  /** Something that could be there. */
  const neighbour = (value: unknown): unknown => {
    if (typeof value === 'number') return value + 1;
    if (typeof value === 'boolean') return !value;
    // The next id.
    return typeof value === 'string' ? value.replace(/\d+$/, (n) => String(Number(n) + 1)) : value;
  };
  const damaged = (text: string, all: readonly { steps: readonly number[]; action: string }[]): string => {
    const file = JSON.parse(text);
    for (const { steps, action } of all) {
      let place = file;
      steps.forEach((step, i) => {
        const keys = Object.keys(place).filter((key) => key !== 'version');
        const key = keys[step % keys.length];
        if (key === undefined) return;
        const next = place[key];
        if (i < steps.length - 1 && typeof next === 'object' && next !== null) place = next;
        else if (action === 'remove' && Array.isArray(place)) place.splice(Number(key), 1);
        else if (action === 'remove') delete place[key];
        else if (action === 'repeat' && Array.isArray(place)) place.push(next);
        else if (action === 'move' && Array.isArray(place)) place.reverse();
        else if (action === 'change') place[key] = neighbour(next);
        else if (action !== 'repeat' && action !== 'move') place[key] = JSON.parse(action);
      });
    }
    return JSON.stringify(file);
  };
  /** Cuts out a piece and puts something else there, without looking at what it is. */
  const scratch = fc.record({
    from: fc.nat({ max: 1e6 }),
    length: fc.nat({ max: 30 }),
    text: fc.oneof(fc.string({ maxLength: 3 }), fc.constantFrom('9', '0', ',', '"', '}', '-', 'e9')),
  });
  const seen = { opened: 0, notJson: 0, malformed: 0, inconsistent: 0, other: 0 };
  const check = (text: string) => {
    const opened = openDesign(text, idSource());
    if (!opened.ok) {
      const { kind } = opened.error;
      seen[kind === 'notJson' || kind === 'malformed' || kind === 'inconsistent' ? kind : 'other']++;
      return;
    }
    seen.opened++;
    const design = opened.value;
    expect(validateDesign(design)).toEqual([]);
    recolorStrips(design.colors, traceAll(design, generatedStrands(design)));
    expectSameAfterSaving(design);
  };
  await fc.assert(
    fc.property(fc.constantFrom(...texts), fc.array(damage, { minLength: 1, maxLength: 2 }), (text, all) =>
      check(damaged(text, all)),
    ),
    { numRuns: 1000, seed: 1 },
  );
  await fc.assert(
    fc.property(fc.constantFrom(...texts), scratch, (text, { from, length, text: scribble }) => {
      const start = from % text.length;
      check(text.slice(0, start) + scribble + text.slice(start + length));
    }),
    { numRuns: 1000, seed: 1 },
  );
  expect(seen.opened).toBeGreaterThan(200);
  expect(seen.notJson).toBeGreaterThan(200);
  expect(seen.malformed).toBeGreaterThan(200);
  expect(seen.inconsistent).toBeGreaterThan(40);
});
