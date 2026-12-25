// The same values give the same strands as in the legacy app, when they are set by hand in the browser.
import { defined } from '../../src/core/brand.ts';
import { alongEdge, type Line } from '../../src/core/geometry/vector.ts';
import type { EditorSession, EditorStep, EditorStrand } from '../support/pattern.ts';
import { type RecordedStrand, recordedScenario, type XY } from '../support/recordings.ts';
import { type DrawnStrand, MotifPanel, strandsIn } from './support/motifPanel.ts';
import { expect, test } from './support/test.ts';

/** The corners of the tiles in the palette of a recorded file. */
const cornersIn = (slfm: string): readonly (readonly { readonly x: number; readonly y: number }[])[] =>
  JSON.parse(slfm).palette.map((tile: { readonly vertices: unknown }) => tile.vertices);

/** A recorded strand with both ends, as the canvas draws it. */
function drawn(
  { start, end, corners }: EditorStrand,
  vertices: readonly { x: number; y: number }[],
): DrawnStrand {
  const endAt = ([edge, proportion]: readonly number[]) => {
    const line: Line<'tile'> = [
      defined(vertices[edge ?? 0], 'corner'),
      defined(vertices[((edge ?? 0) + 1) % vertices.length], 'corner'),
    ];
    return alongEdge(line, proportion ?? 0);
  };
  return [endAt(start), ...corners.map(([x, y]) => ({ x, y })), endAt(end)];
}

function expectDrawn(actual: readonly DrawnStrand[], wanted: readonly DrawnStrand[]): void {
  expect(actual.map((strand) => strand.length)).toEqual(wanted.map((strand) => strand.length));
  for (const [i, strand] of wanted.entries()) {
    for (const [j, { x, y }] of strand.entries()) {
      const at = actual[i]?.[j];
      expect(Math.hypot((at?.x ?? NaN) - x, (at?.y ?? NaN) - y), `strand ${i}, corner ${j}`).toBeLessThan(
        0.01,
      );
    }
  }
}

const regular = recordedScenario<{
  readonly slfm: string;
  readonly motifs: readonly {
    readonly sides: number;
    readonly motif: string;
    readonly drawings: readonly {
      readonly at: string;
      readonly angle: number;
      readonly depths: readonly (readonly [asked: number, drawn: number | null])[];
      readonly strands: readonly { readonly drawnDepth: number; readonly strands: readonly EditorStrand[] }[];
    }[];
  }[];
}>('motifs-regular');

for (const [motif, name] of [
  ['Star', 'Star'],
  ['Rosette', 'Rosette'],
  ['Extended Rosette', 'Extended rosette'],
] as const) {
  test(`${name} on 10 sides`, async ({ editor }) => {
    await editor.openText(regular.slfm);
    const panel = new MotifPanel(editor);
    const tile = cornersIn(regular.slfm).findIndex((corners) => corners.length === 10);
    await panel.open(tile);
    await panel.motif(name).click();
    const recorded = regular.motifs.find((one) => one.motif === motif && one.sides === 10);
    let compared = 0;
    for (const { at, angle, depths, strands } of defined(recorded, 'motif').drawings) {
      if (at !== 'default' && at !== 'between') continue;
      for (const { drawnDepth, strands: wanted } of strands) {
        const [depth] = defined(
          depths.find(([, some]) => some === drawnDepth),
          'depth',
        );
        await panel.type('Angle', angle);
        await panel.type('Depth', depth);
        await expect
          .poll(async () => (await panel.strands(tile))[0]?.[1]?.x)
          .toBeCloseTo(wanted[0]?.corners[0]?.[0] ?? NaN, 2);
        expectDrawn(
          await panel.strands(tile),
          wanted.map((strand) => drawn(strand, defined(cornersIn(regular.slfm)[tile], 'tile'))),
        );
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(2);
  });
}

test('Hankin on tiles of all kinds', async ({ editor }) => {
  const { constructed } = recordedScenario<{
    readonly constructed: {
      readonly slfm: string;
      readonly tiles: readonly {
        readonly about: string;
        readonly vertices: readonly XY[];
        readonly cases: readonly {
          readonly angle: number;
          readonly offset: number;
          readonly strands: readonly EditorStrand[];
        }[];
      }[];
    };
  }>('motifs-hankin');
  await editor.openText(constructed.slfm);
  const panel = new MotifPanel(editor);
  for (const about of ['rhombus 72', 'L shape, concave with unequal sides', 'trapezoid']) {
    const tile = constructed.tiles.findIndex((one) => one.about === about);
    const { vertices, cases } = defined(constructed.tiles[tile], about);
    const corners = vertices.map(([x, y]) => ({ x, y }));
    const { angle, offset, strands } = defined(
      cases.find((one) => one.angle === 60 && one.offset === 0.17 && one.strands.length > 0) ??
        cases.find((one) => one.offset !== 0 && one.strands.length > 0),
      'case with strands',
    );
    await panel.open(tile);
    await panel.motif('Hankin').click();
    await panel.type('Angle', angle);
    await panel.type('Offset', offset);
    await expect.poll(async () => (await panel.strands(tile)).length).toBe(strands.length);
    // The order of the strands depends on how the tile is stored, and here only the shapes count.
    const places = (some: readonly DrawnStrand[]) =>
      some
        .map((strand) =>
          strand.map(({ x, y }) => ({ x: Math.abs(x) < 0.005 ? 0 : x, y: Math.abs(y) < 0.005 ? 0 : y })),
        )
        .map((strand) => ((strand[0]?.x ?? 0) > (strand.at(-1)?.x ?? 0) ? strand.toReversed() : strand))
        .sort((a, b) => (a[0]?.x ?? 0) - (b[0]?.x ?? 0) || (a[0]?.y ?? 0) - (b[0]?.y ?? 0));
    expect(places(await panel.strands(tile)).length).toBe(strands.length);
    expectDrawn(places(await panel.strands(tile)), places(strands.map((strand) => drawn(strand, corners))));
    await panel.cancel.click();
  }
});

const SYMMETRIES: Readonly<Record<string, string>> = {
  mirrorCrop: 'Mirrored, rays extended',
  mirrorNoCrop: 'Mirrored, rays truncated',
  noMirror: 'Not mirrored',
};

/** Does what was done in the legacy app, with the parts that the panel has for it. */
async function repeat(panel: MotifPanel, { action }: EditorStep): Promise<void> {
  const patterns = panel.region.getByRole('region', { name: 'Patterns' });
  const radio = (name: string) => panel.region.getByRole('radio', { name });
  switch (action.do) {
    case 'open':
      return panel.open(action.tile ?? 0);
    case 'motif':
      await panel.motif('Custom').click();
      await panel.section('Edges').click();
      return panel.section('Offsets').click();
    case 'controlPoints':
      return panel.type('Control points', defined(action.value, 'number'));
    case 'drag': {
      const name = `Control point ${defined(action.point, 'point') + 1}`;
      const isOneOfSeveral = (await patterns.getByRole('checkbox').count()) > 0;
      const by = defined(action.by, 'distance');
      return panel.nudge(isOneOfSeveral ? `${name} of pattern ${(action.template ?? 0) + 1}` : name, by);
    }
    case 'edgeRule':
      await radio('By a rule').click();
      await panel.type('Interval', defined(action.interval, 'interval'));
      await panel.type('First edge', defined(action.start, 'start'));
      return panel.type('Span', defined(action.span, 'span'));
    case 'edgeList':
      await radio('From a list').click();
      return panel.field('List of edges').fill(defined(action.text, 'list'));
    case 'symmetry':
      return radio(defined(SYMMETRIES[action.value ?? ''], 'symmetry')).click();
    case 'startOffset':
    case 'endOffset':
      return panel.type(
        action.do === 'startOffset' ? 'Start offset' : 'End offset',
        defined(action.value, 'offset'),
      );
    case 'addTemplate':
      return patterns.getByRole('button', { name: 'Add' }).click();
    case 'selectTemplate':
      return patterns
        .getByRole('button', { name: `Pattern ${defined(action.template, 'pattern') + 1}` })
        .click();
    default:
      throw new Error(`Nobody knows how to do ${action.do}`);
  }
}

for (const [about, compared] of [
  ['journal paper figures 7 and 8, and the same edge mappings in docs.jade', 9],
  ['flipped edges in docs.jade', 10],
  ['start and end offsets', 12],
  ['several templates on one tile', 11],
] as const) {
  test(`Custom: ${about}`, async ({ editor }) => {
    const sessions = recordedScenario<readonly EditorSession[]>('motifs-custom');
    const { slfm, steps } = defined(
      sessions.find((session) => session.about === about),
      'session',
    );
    const [corners = []] = cornersIn(defined(slfm, 'palette'));
    await editor.openText(defined(slfm, 'palette'));
    const panel = new MotifPanel(editor);
    let same = 0;
    for (const [i, step] of steps.entries()) {
      if (step.action.do === 'confirm') continue;
      await test.step(`${i} ${step.action.do}`, () => repeat(panel, step));
      const { state } = step;
      // The legacy form said that a new pattern has truncated rays, which came true with the first change.
      if (step.action.do === 'selectTemplate' && state?.form?.edges === 'manual') {
        await panel.region.getByRole('radio', { name: 'Mirrored, rays truncated' }).click();
        continue;
      }
      if (!state) continue;
      await expect(async () => {
        expectDrawn(
          await panel.strands(0),
          state.strands.map((strand) => drawn(strand, corners)),
        );
      }, `${i} ${step.action.do}`).toPass({ timeout: 2000 });
      same++;
    }
    expect(same).toBe(compared);
  });
}

test('Inferred: squares between octagons with two different stars, from the journal paper', async ({
  editor,
  page,
}) => {
  const { journalFigure6: figure } = recordedScenario<{
    readonly journalFigure6: {
      readonly input: string;
      readonly steps: readonly {
        readonly placed: readonly { readonly strands: readonly RecordedStrand[] }[];
      }[];
    };
  }>('infer');
  await editor.openText(figure.input);
  await editor.button('More options').click();
  await page.getByRole('menuitemcheckbox', { name: 'Offer inferred motifs' }).click();
  await page.keyboard.press('Escape');
  const panel = new MotifPanel(editor);
  await panel.open(0);
  await panel.motif('Inferred').click();
  await panel.apply.click();
  // Those that have strands of their own, in the order in which they are on the canvas.
  const paths = editor.canvas.locator('[data-group] > .stroke-strand > path');
  const wanted = defined(figure.steps[1], 'step').placed;
  await expect(paths).toHaveCount(wanted.length);
  for (const [i, { strands }] of wanted.entries()) {
    const actual = strandsIn((await paths.nth(i).getAttribute('d')) ?? '');
    expectDrawn(
      actual,
      strands.map(({ start, end, corners }) =>
        [start.point, ...corners, end.point].map(([x, y]) => ({ x, y })),
      ),
    );
  }
});
