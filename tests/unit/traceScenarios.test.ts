import { describe, expect, test } from 'vitest';
import { defined, degrees, groupId, tileId } from '../../src/core/brand.ts';
import { identity } from '../../src/core/geometry/space.ts';
import {
  type Design,
  EMPTY_DESIGN,
  type MeasuredGroup,
  type MeasuredTile,
} from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import { generateStrands } from '../../src/core/pattern/generate.ts';
import { cutTemplate } from '../../src/core/trace/cutTemplate.ts';
import { outlineStrips } from '../../src/core/trace/outline.ts';
import { OutlineCache } from '../../src/core/trace/outlineCache.ts';
import type { StrandTable } from '../../src/core/trace/traceGroup.ts';
import { expectLengths, LENGTH_TOLERANCE } from '../support/compare.ts';
import { withFoundStrip } from '../support/crop.ts';
import { cornersNowKept, type EditorStep, importMotif } from '../support/pattern.ts';
import {
  corpusText,
  type RecordedCrop,
  type RecordedGroup,
  type RecordedOutlines,
  type RecordedSettings,
  type RecordedStrand,
  type RecordedStrip,
  type RecordedTrace,
  recordedScenario,
} from '../support/recordings.ts';
import {
  definitionsOf,
  expectCutTemplate,
  expectRecordedStrips,
  openStored,
  outlineDistance,
  specsFrom,
  traceAll,
  withCrop,
  withGroups,
  worstOutline,
} from '../support/trace.ts';

type Groups = readonly (readonly RecordedStrip[])[];

const outlinesOf = (design: Design, strands: StrandTable) => {
  const cache = new OutlineCache();
  return traceAll(design, strands).map((group) => outlineStrips(design, group, cache));
};

interface TracedDesign {
  readonly name: string;
  readonly input: string;
  /** null when the legacy strip view fails to open. */
  readonly traced: RecordedTrace | null;
  readonly outlines: RecordedOutlines | null;
}

describe('small designs that show one thing each', () => {
  const designs = [
    ...recordedScenario<readonly TracedDesign[]>('strip-joints'),
    ...recordedScenario<{ readonly designs: readonly TracedDesign[] }>('over-under').designs,
  ];

  const asRecorded = designs.filter(
    ({ name, traced }) => traced !== null && name !== 'nearly straight strands',
  );
  test.each(asRecorded)('$name', ({ input, traced, outlines }) => {
    const { design, storedStrands } = openStored(input);
    const recorded = defined(traced, 'trace');
    expectRecordedStrips(design, storedStrands, recorded.groups);
    expectCutTemplate(
      cutTemplate(
        recorded.groups.flat().map((strip) => strip.lengths),
        design.settings,
      ),
      recorded.cutTemplate,
    );
    const { distance, at } = worstOutline(outlinesOf(design, storedStrands), defined(outlines, 'outlines'));
    expect(distance, at).toBeLessThan(0.1);
  });

  test('nearly straight strands, of which one no longer keeps its crease', () => {
    const { input, traced, outlines } = defined(
      designs.find(({ name }) => name === 'nearly straight strands'),
      'design',
    );
    const { design, storedStrands } = openStored(input);
    // Strip 2 runs in the direction of -x, where the legacy app doesn't see that a crease is slight. Strip 1
    // crosses it.
    const lengths = new Map([
      [1, [[7.684, 11.316, 12, 12, 7]]],
      [2, [[19, 31]]],
    ]);
    const [strips = []] = defined(traced, 'trace').groups;
    expect(() => expectRecordedStrips(design, storedStrands, [strips])).toThrow();
    expectRecordedStrips(design, storedStrands, [
      strips.map((strip, s) => ({ ...strip, lengths: lengths.get(s) ?? strip.lengths })),
    ]);
    const [drawn = []] = outlinesOf(design, storedStrands);
    const distances = drawn.map((outline, s) => outlineDistance(outline, outlines?.[0]?.[s] ?? []));
    // The crease was 0.655 px off the straight line.
    expect(distances.map((distance) => (distance < 0.1 ? 0 : 1))).toEqual([0, 1, 1, 0, 0]);
    expect(Math.max(...distances)).toBeLessThan(0.7);
  });

  const open = (name: string) => {
    const { input, traced } = defined(
      designs.find((design) => design.name === name),
      name,
    );
    expect(traced).toBeNull();
    const { design, storedStrands } = openStored(input);
    const [strips = []] = traceAll(design, storedStrands).map((group) => group.strips);
    expect(outlinesOf(design, storedStrands).flat()).toHaveLength(strips.length);
    return strips.map(({ path, closed, startsOver, lengths }) => ({
      strands: path.map(({ strand }) => strand.strand),
      closed,
      startsOver,
      segments: lengths.map((segment) => segment.length),
    }));
  };

  // The next two make the legacy app fail, so there is nothing to compare with.
  test('loop of one strand is a closed strip with a tab', () => {
    expect(open('loop of one strand')).toEqual([
      { strands: [0], closed: true, startsOver: true, segments: [1, 2, 1] },
      { strands: [1], closed: false, startsOver: false, segments: [2] },
    ]);
  });

  test('a strand that another one bounced into is not used twice', () => {
    expect(open('twoStrandsMeetOneOtherOrder')).toEqual([
      { strands: [0, 1], closed: false, startsOver: false, segments: [1, 1] },
      { strands: [0], closed: false, startsOver: false, segments: [1] },
    ]);
  });
});

interface GroupScenario {
  readonly files: Readonly<Record<string, string>>;
  readonly cases: readonly {
    readonly name: string;
    readonly start: string;
    readonly steps: readonly {
      readonly groups?: readonly RecordedGroup[];
      /** null when strip view didn't open, because joining left a link in one direction only. */
      readonly strips?: Groups | null;
    }[];
  }[];
}

describe.each(['joins', 'breaks', 'copies', 'non-planar'])('%s', (name) => {
  const { files, cases } = recordedScenario<GroupScenario>(name);
  const traced = cases.filter(({ steps }) => steps.some(({ strips }) => strips));
  test.each(traced.map((spec) => [spec.name, spec] as const))('%s', (_, { start, steps }) => {
    const text = files[start] ?? corpusText(start);
    const { design: opened, storedStrands } = openStored(text);
    const defs = definitionsOf(text, opened);
    let design = opened;
    for (const { groups, strips } of steps) {
      if (groups) design = withGroups(opened, groups, defs);
      if (strips) expectRecordedStrips(design, storedStrands, strips);
    }
  });
});

interface CropRun {
  readonly about: string;
  readonly steps: readonly {
    readonly action: { readonly do: string; readonly group?: number };
    readonly crop: RecordedCrop;
    readonly traced?: { readonly groups: Groups; readonly stripViewFailed?: string };
  }[];
}
interface CropPart {
  readonly design?: string;
  readonly input?: string;
  readonly runs: readonly CropRun[];
}

describe('choosing crop points', () => {
  const { about: _, ...parts } = recordedScenario<
    { readonly about: string } & Readonly<Record<string, CropPart | string>>
  >('crop-clicks');
  const runs = Object.entries(parts).flatMap(([part, value]) =>
    typeof value === 'string'
      ? []
      : value.runs.map((run) => ({ part, text: value.input ?? corpusText(value.design ?? ''), ...run })),
  );

  test.each(runs)('$part: $about', ({ about, text, steps }) => {
    const { design: opened, storedStrands } = openStored(text);
    let design = opened;
    let cached: Design | null = null;
    for (const { action, crop, traced } of steps) {
      if (action.do === 'deleteGroup') {
        design = { ...design, groups: design.groups.filter((_, g) => g !== action.group) };
      }
      // The legacy app keeps showing the old strips after the crop switch is used.
      if (!['trace', 'tileView', 'cropSwitch'].includes(action.do)) cached = null;
      if (!traced) continue;
      cached ??= withCrop(design, crop.enabled, crop.points);
      const groups = withFoundStrip(about, traced.groups);
      expectRecordedStrips(cached, storedStrands, groups);
      // The legacy app can't draw these if every strand that another one crosses at an edge is cropped away.
      expect(outlinesOf(cached, storedStrands).map((group) => group.length)).toEqual(
        groups.map((group) => group.length),
      );
    }
  });
});

interface Version02 {
  readonly withSections: { readonly input: string; readonly traced: RecordedTrace };
  readonly withoutSections: {
    readonly input: string;
    readonly saveAndReload: { readonly savedText: string; readonly traced: RecordedTrace };
  };
}

describe('version 0.2 files', () => {
  const { withSections, withoutSections } = recordedScenario<Version02>('version-02');

  test('tiles with strands of their own', () => {
    const { design, storedStrands } = openStored(withSections.input);
    const placed = design.groups.flatMap(({ id }) => indexDesign(design).tiles(id));
    expect(placed.some(({ tile }) => tile.ownStrands)).toBe(true);
    expectRecordedStrips(design, storedStrands, withSections.traced.groups);
  });

  test('without crossings in the file, which the legacy app cannot trace', () => {
    const { design, storedStrands } = openStored(withoutSections.input);
    expectRecordedStrips(design, storedStrands, withSections.traced.groups);
  });

  test('saved again as version 0.3', () => {
    const { savedText, traced } = withoutSections.saveAndReload;
    const { design, storedStrands } = openStored(savedText);
    expectRecordedStrips(design, storedStrands, traced.groups);
  });
});

interface InferCase {
  readonly input: string;
  readonly actions: readonly {
    readonly do: string;
    readonly polygonID?: number;
    readonly motif?: string;
    readonly param1?: number;
    readonly param2?: number;
  }[];
  readonly placed: readonly {
    readonly tile: number;
    readonly strands: readonly RecordedStrand[];
  }[];
  readonly traced: RecordedTrace;
}

describe('inferred strands', () => {
  const recorded = recordedScenario<
    Readonly<Record<string, InferCase>> & {
      readonly journalFigure6: {
        readonly input: string;
        readonly flatterStars: Omit<InferCase, 'input'>;
        readonly save: { readonly savedText: string; readonly reload: Pick<InferCase, 'traced'> };
      };
    }
  >('infer');
  const { flatterStars, save, input: figure6 } = recorded.journalFigure6;

  test.each([
    ...['unevenEdges', 'offCentre', 'perpendicular', 'oneJoinedEdge'].map(
      (name) => [name, defined(recorded[name], name)] as const,
    ),
    ['journal Fig. 6 with flatter stars', { ...flatterStars, input: figure6 }] as const,
  ])('%s', (_, { input, actions, placed, traced }) => {
    const { design, storedStrands } = openStored(input);
    const defs = definitionsOf(input, design);
    const changed = new Map(
      actions.flatMap(({ polygonID, motif, param1 = 0, param2 = 0 }) =>
        polygonID === undefined || motif === undefined
          ? []
          : [
              [
                defs.get(polygonID),
                motif === 'Infer'
                  ? ({ kind: 'infer' } as const)
                  : ({ kind: 'star', angle: degrees(param1), depth: param2 } as const),
              ] as const,
            ],
      ),
    );
    const [group] = design.groups;
    if (group?.kind !== 'measured') throw new Error('Expected a measured group');
    const sidesOf = (tile: MeasuredTile) =>
      shapeEdges(
        defined(
          design.palette.find((def) => def.id === tile.def),
          'definition',
        ).shape,
      ).length;
    const tiles = group.tiles.map((tile, t): MeasuredTile => {
      const strands = placed.find((entry) => entry.tile === t)?.strands;
      return strands ? { ...tile, ownStrands: specsFrom(strands, sidesOf(tile)) } : tile;
    });
    const palette = design.palette.map((def) => ({ ...def, motif: changed.get(def.id) ?? def.motif }));
    const table = new Map(
      palette.map((def) => [
        def.id,
        changed.has(def.id) ? generateStrands(def) : (storedStrands.get(def.id) ?? []),
      ]),
    );
    expectRecordedStrips({ ...design, palette, groups: [{ ...group, tiles }] }, table, traced.groups);
  });

  test('are not in a saved file', () => {
    const { design, storedStrands } = openStored(save.savedText);
    expectRecordedStrips(design, storedStrands, save.reload.traced.groups);
  });
});

interface MergeCase {
  readonly about: string;
  readonly slfm: string;
  readonly steps: readonly EditorStep[];
  readonly before: readonly RecordedStrand[];
  readonly after: readonly RecordedStrand[];
  readonly strips: readonly RecordedStrip[];
}

describe('slight creases on one square', () => {
  const { drawn } = recordedScenario<{ readonly drawn: readonly MergeCase[] }>('motifs-merge');
  test.each(drawn)('$about', ({ about, slfm, steps, before, after, strips }) => {
    const def = importMotif(slfm, 0, defined(steps.at(-1)?.palette?.motif, 'motif'));
    const tile: MeasuredTile = { id: tileId('tile'), def: def.id, toGroup: identity() };
    const group: MeasuredGroup = {
      kind: 'measured',
      id: groupId('group'),
      toCanvas: identity(),
      tiles: [tile],
      planarJoins: [],
      nonPlanarJoins: [],
    };
    const design: Design = { ...EMPTY_DESIGN, palette: [def], groups: [group] };
    // Nothing crosses the strands that now merge otherwise, so their strips have no slits.
    const line = cornersNowKept(about, before, after);
    const lengths = line
      ?.slice(1)
      .map(([x, y], i) => [Math.hypot(x - defined(line[i], 'point')[0], y - defined(line[i], 'point')[1])]);
    expectRecordedStrips(design, new Map([[def.id, generateStrands(def)]]), [
      strips.map((strip) => ({ ...strip, lengths: lengths ?? strip.lengths })),
    ]);
  });
});

interface SliderStep {
  readonly do: { readonly kind: string; readonly setting?: string };
  readonly after?: {
    readonly settings?: RecordedSettings;
    readonly lengths?: readonly (readonly RecordedStrip['lengths'][])[];
    readonly outlines?: RecordedOutlines;
  };
}
type SliderRun = { readonly steps: readonly SliderStep[] };

describe('thickness and extension', () => {
  const { movingSliders, tracingWithoutExtension } =
    recordedScenario<Readonly<Record<'movingSliders' | 'tracingWithoutExtension', SliderRun>>>(
      'strip-settings',
    );

  test.each([
    ['gallery/foliage', movingSliders, { lengths: 5, outlines: 2 }],
    ['starter/hexagons', tracingWithoutExtension, { lengths: 4, outlines: 2 }],
  ] as const)('%s', (name, { steps }, wanted) => {
    const compared = { lengths: 0, outlines: 0 };
    const text = corpusText(name);
    const { design: opened, storedStrands } = openStored(text);
    let design = opened;
    let redrawn = true;
    for (const { do: action, after } of steps) {
      if (Array.isArray(after)) design = withGroups(opened, after, definitionsOf(text, opened));
      // Moving the extension slider only redraws the ends of strips, not the strips that they cover.
      if (action.kind === 'openStripView') redrawn = true;
      if (action.setting === 'extension') redrawn = false;
      if (!after?.settings || !after.outlines || !after.lengths) continue;
      const changed = { ...design, settings: after.settings };
      const lengths = traceAll(changed, storedStrands).map((group) => group.strips.map((s) => s.lengths));
      after.lengths.forEach((strips, g) => {
        strips.forEach((recorded, s) => {
          expectLengths(defined(lengths[g]?.[s], 'strip'), recorded, LENGTH_TOLERANCE, `strip ${s}`);
        });
      });
      compared.lengths++;
      if (!redrawn) continue;
      const { distance, at } = worstOutline(outlinesOf(changed, storedStrands), after.outlines);
      expect(distance, at).toBeLessThan(0.1);
      compared.outlines++;
    }
    expect(compared).toEqual(wanted);
  });
});
