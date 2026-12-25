import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { cropSpots } from '../../src/core/crop/cropSpots.ts';
import { apply } from '../../src/core/geometry/space.ts';
import { samePlace } from '../../src/core/geometry/vector.ts';
import type { Design } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { validateDesign } from '../../src/core/model/validate.ts';
import { APART } from '../../src/core/tolerances.ts';
import type { StrandTable } from '../../src/core/trace/traceGroup.ts';
import { expectPoint, openCorpus, openText } from '../support/compare.ts';
import { expectCut, expectHull, placedTiles, toSpot, uncroppedStrands } from '../support/crop.ts';
import { cropped as croppedTo, regionOf, spotAt, uncropped as withoutCrop } from '../support/crops.ts';
import {
  DESIGNS,
  type RecordedCrop,
  type RecordedTrace,
  recordedDesign,
  recordedScenario,
} from '../support/recordings.ts';

const recordings = DESIGNS.map((name) => ({ name, recorded: recordedDesign(name) }));
const cropped = recordings.filter(({ recorded }) => recorded.traced.cut !== null);

/**
 * How many recorded hull corners are now left out, because they are only there due to rounding: crop points on
 * a side of the hull, off by about 1e-13 px. By design, or by the session that clicks them.
 */
const FLAT_CORNERS: Readonly<Record<string, number>> = {
  'gallery/hibiscus_buggy': 5,
  'Select All and Reset.': 2,
  'Points in both groups, then only in the first.': 4,
};

/**
 * Pieces that the legacy app lost in these sessions, as "tile/strand". They bend on a crop line, and the
 * segment that begins there goes missing.
 */
const NOW_FOUND: Readonly<Record<string, readonly string[]>> = {
  'Here a strand still counts as crossing at a tile edge although every other strand there is cropped away. Drawing the outlines fails and strip view does not open.':
    ['2/1'],
  'Saved after choosing points.': ['5/5'],
  'Here the vertices of neighbouring tiles have exactly the same position. After opening the file, all of them are selected and not just the one that was clicked.':
    ['9/1'],
};

test('the corpus has cropped designs in it', () => {
  expect(cropped).toHaveLength(20);
});

describe.each(cropped)('$name', ({ name, recorded }) => {
  const { design, storedStrands } = openCorpus(name);
  const index = indexDesign(design);

  test('has the recorded hull', () => {
    expect(expectHull(regionOf(design), recorded.crop.hull, name)).toBe(FLAT_CORNERS[name] ?? 0);
  });

  test('has the recorded strands left after cropping', () => {
    const cut = defined(recorded.traced.cut, 'cut strands');
    const { count, found } = expectCut(design, storedStrands, cut, recorded.crop.hull);
    expect(count).toBeGreaterThan(0);
    expect(found).toEqual([]);
  });

  test('has each recorded crop point at a spot that can be picked', () => {
    const [group] = design.groups;
    const spots = cropSpots(index, defined(group, 'group').id);
    const toCanvas = defined(group, 'group').toCanvas;
    for (const point of recorded.crop.points) {
      const at = spotAt(index, toSpot(index, point));
      expectPoint(at, point.at, 1e-6, `${point.kind} of tile ${point.tile}`);
      expect(spots.some((spot) => samePlace(apply(toCanvas, spot.at), at, APART))).toBe(true);
    }
    expect(spots.filter(({ isCorner }) => isCorner)).toHaveLength(regionOf(design)?.length ?? 0);
  });
});

test('designs that were traced without cropping have no region', () => {
  const uncropped = recordings.filter(({ recorded }) => recorded.traced.cut === null);
  expect(uncropped.length).toBeGreaterThan(50);
  for (const { name, recorded } of uncropped) {
    const region = regionOf(openCorpus(name).design);
    expect(region, name).toBeNull();
    expect(recorded.crop.enabled && recorded.crop.hull.length >= 3, name).toBe(false);
  }
});

test('which cropped designs also need nearly parallel segments merged', () => {
  const merged = cropped.filter(({ name }) => {
    const { design, storedStrands } = openCorpus(name);
    return placedTiles(indexDesign(design)).some((placed) => {
      const asStored = uncroppedStrands(placed, storedStrands, (strands) => strands);
      return uncroppedStrands(placed, storedStrands) !== asStored && !placed.tile.ownStrands;
    });
  });
  expect(merged.map(({ name }) => name)).toEqual([
    'gallery/girih_i',
    'gallery/girih_i_colored',
    'gallery/hibiscus',
    'gallery/hibiscus_buggy',
  ]);
});

type RecordedPoint = RecordedCrop['points'][number];
type Action =
  | { readonly do: 'enterCropView' | 'exitCropView' | 'selectAll' | 'reset' | 'trace' | 'tileView' }
  | { readonly do: 'click'; readonly point: Pick<RecordedPoint, 'kind' | 'group' | 'tile' | 'index'> }
  | { readonly do: 'cropSwitch' | 'cropFeature'; readonly on: boolean }
  | { readonly do: 'moveGroup'; readonly group: number }
  | { readonly do: 'deleteGroup'; readonly group: number }
  | { readonly do: 'saveAndOpen'; readonly file: string };
interface Step {
  readonly action: Action;
  readonly crop: RecordedCrop;
  readonly traced?: Pick<RecordedTrace, 'cut'>;
}
interface Run {
  readonly about: string;
  readonly steps: readonly Step[];
}
interface CropClicks {
  readonly oneGroup: { readonly design: string; readonly runs: readonly Run[] };
  readonly savedFiles: { readonly design: string; readonly runs: readonly Run[] };
  readonly coincidentPoints: { readonly design: string; readonly runs: readonly Run[] };
  readonly tileEdges: { readonly design: string; readonly runs: readonly Run[] };
  readonly twoGroups: { readonly input: string; readonly runs: readonly Run[] };
}

/** Follows a recorded session and compares the hull after every step and the strands after every trace. */
function replay(opened: { readonly design: Design; readonly storedStrands: StrandTable }, run: Run) {
  let { design, storedStrands } = opened;
  // What the legacy app knows can be older than the design. It keeps its strips until the crop points change,
  // and moves crop points along with their group when crop view or strip view opens.
  let traceIsOld = true;
  let pointsAreOld = false;
  const seen = { hulls: 0, uncropped: 0, cropped: 0, flatCorners: 0, found: new Set<string>() };
  run.steps.forEach(({ action, crop, traced }, i) => {
    const where = `step ${i} ${action.do}`;
    if (action.do === 'saveAndOpen') {
      ({ design, storedStrands } = openText(action.file));
      pointsAreOld = false;
    } else if (action.do === 'moveGroup') {
      design = moveGroup(design, action.group, savedAfter(run, i));
      pointsAreOld = true;
    } else if (action.do === 'deleteGroup') {
      const groups = design.groups.filter((_, g) => g !== action.group);
      design = withoutCrop({ ...design, groups });
      pointsAreOld = true;
    } else if (action.do === 'enterCropView' || action.do === 'trace') {
      pointsAreOld = false;
    }
    if (['click', 'selectAll', 'reset', 'saveAndOpen', 'moveGroup', 'deleteGroup'].includes(action.do)) {
      traceIsOld = true;
    }
    if (action.do !== 'saveAndOpen') {
      const spots = crop.points.map((point) => toSpot(indexDesign(design), point));
      design = croppedTo(design, spots, crop.enabled);
    }
    expect(validateDesign(design)).toEqual([]);
    if (pointsAreOld) return;

    const region = regionOf(design);
    if (crop.enabled && crop.hull.length >= 3) {
      seen.flatCorners = Math.max(seen.flatCorners, expectHull(region, crop.hull, where));
      seen.hulls++;
    } else {
      expect(region, where).toBeNull();
    }
    if (!traced || !traceIsOld) return;
    traceIsOld = false;
    if (traced.cut) {
      const { found } = expectCut(design, storedStrands, traced.cut, crop.hull);
      for (const piece of found) seen.found.add(piece);
      seen.cropped++;
    } else {
      expect(region, where).toBeNull();
      seen.uncropped++;
    }
  });
  return seen;
}

/** The mouse doesn't move a group by exactly whole pixels, so take its new place from the next saved file. */
function moveGroup(design: Design, moved: number, saved: Design): Design {
  const toCanvas = defined(saved.groups[moved], 'moved group').toCanvas;
  return {
    ...design,
    groups: design.groups.map((group, g) => (g === moved ? { ...group, toCanvas } : group)),
  };
}

function savedAfter(run: Run, i: number): Design {
  for (const { action } of run.steps.slice(i)) {
    if (action.do === 'saveAndOpen') return openText(action.file).design;
  }
  throw new Error('No file was saved after moving the group');
}

describe('clicking crop points', () => {
  const clicks = recordedScenario<CropClicks>('crop-clicks');
  const cases = [
    ...[clicks.oneGroup, clicks.savedFiles, clicks.coincidentPoints, clicks.tileEdges].flatMap(
      ({ design, runs }) => runs.map((run) => ({ run, about: run.about, open: () => openCorpus(design) })),
    ),
    ...clicks.twoGroups.runs.map((run) => ({
      run,
      about: run.about,
      open: () => openText(clicks.twoGroups.input),
    })),
  ];

  test.each(cases)('$about', ({ run, open }) => {
    const seen = replay(open(), run);
    expect(seen.cropped + seen.uncropped).toBeGreaterThan(0);
    expect(seen.flatCorners).toBe(FLAT_CORNERS[run.about] ?? 0);
    expect([...seen.found]).toEqual(NOW_FOUND[run.about] ?? []);
  });

  test('covers every kind of session', () => {
    const seen = cases.map(({ run, open }) => replay(open(), run));
    expect(seen.reduce((sum, { cropped }) => sum + cropped, 0)).toBe(15);
    expect(seen.reduce((sum, { uncropped }) => sum + uncropped, 0)).toBe(6);
  });
});
