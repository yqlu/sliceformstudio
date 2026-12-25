// Replays what tests/recorder/scenarios/pattern-editor.ts and motifs-custom.ts did in the legacy editor.
import { describe, expect, test } from 'vitest';
import { defined, edgeIndex, tileDefId } from '../../src/core/brand.ts';
import { apply, invert } from '../../src/core/geometry/space.ts';
import { type ParameterRange, snapToRange } from '../../src/core/model/parameterRange.ts';
import { edgeLengthOf, shapeEdges } from '../../src/core/model/shape.ts';
import {
  type CustomTemplate,
  isDrawn,
  type Motif,
  type TileDef,
  type TileShape,
} from '../../src/core/model/tile.ts';
import {
  edgePairs,
  moveTemplateStart,
  templateFrame,
  withControlPointCount,
} from '../../src/core/pattern/customTemplate.ts';
import { strandsInside } from '../../src/core/pattern/inside.ts';
import { addedTemplate } from '../../src/core/pattern/newTemplate.ts';
import {
  defaultMotif,
  MOTIF_PARAMETERS,
  offeredMotifs,
  openingMotif,
} from '../../src/core/pattern/parameters.ts';
import { expectPoint, openText } from '../support/compare.ts';
import { generateStrands } from '../support/drawn.ts';
import {
  type EditorAction,
  type EditorMotif,
  type EditorSession,
  type EditorState,
  type EditorStep,
  type EditorTemplate,
  expectEditorStrands,
  importMotif,
  MOTIF_KINDS,
} from '../support/pattern.ts';
import { corpusText, recordedScenario } from '../support/recordings.ts';

const UNEQUAL =
  'unequal sides, two templates: both are scaled by the start edge in the form, not by their own';

/** Steps after which the legacy editor doesn't show what its settings stand for. */
const OUT_OF_STEP: Readonly<Record<string, readonly number[]>> = {
  // Selecting a template redraws the tile while the form is only half filled in. The next change corrects it.
  'several templates on one tile': [10],
  'selecting a template with another offset gives it the control points of the previous one': [5],
  // The editor and the palette keep the strands from the file, in its order, until the first change.
  'opening shows the strands in the file, and Confirm keeps them in the palette but not on the canvas': [
    0, 1, 2,
  ],
  // One of the templates is drawn at the scale of the other one's start edge. Tested on its own below.
  [UNEQUAL]: [10, 11, 12, 13, 14],
};
/** Steps after which the legacy warning is about something other than the strands on show. */
const STALE_WARNING: Readonly<Record<string, readonly number[]>> = {
  'picking a motif that cannot be drawn with the sliders of the previous one breaks the list of motifs': [11],
  'opening a Custom tile after another can turn Confirm off although nothing shown is outside': [2],
};

/** Steps after which there is a warning now and wasn't one then, or the other way round. */
const WARNING_CHANGED: Readonly<Record<string, readonly number[]>> = {
  // It was about a corner far away. Mirrored rays don't have it any more if they are parallel.
  'mirrored rays that line up, almost line up, or never meet': [8, 9],
  // Only the corners were checked.
  'a strand may leave a concave tile between its corners': [3],
};

interface Step extends EditorStep {
  readonly about: string;
  readonly index: number;
  readonly where: string;
  /** The text of a file with the palette, and the tile that is open. */
  readonly file: string;
  readonly tile: number;
  readonly shape: TileShape;
  readonly previous: EditorState | undefined;
}

const sessions = [
  ...recordedScenario<EditorSession[]>('motifs-custom'),
  ...recordedScenario<EditorSession[]>('pattern-editor'),
].map(({ about, start, slfm, steps }) => {
  const file = 'design' in start ? corpusText(start.design) : defined(slfm, 'palette');
  const { palette } = openText(file).design;
  let tile = 0;
  return {
    about,
    steps: steps.map((step, index): Step => {
      tile = step.action.do === 'open' ? defined(step.action.tile, 'tile') : tile;
      const { shape } = defined(palette[tile], 'definition');
      const where = `${about}, step ${index} ${step.action.do}`;
      return { ...step, about, index, where, file, tile, shape, previous: steps[index - 1]?.state };
    }),
  };
});
const allSteps = sessions.flatMap(({ steps }) => steps);
const stepsBy = (...names: readonly string[]) => allSteps.filter(({ action }) => names.includes(action.do));

/** The legacy app threw, so it still shows what was there before. */
const failed = ({ errors }: EditorStep) => errors?.some((error) => error.startsWith('uncaught')) ?? false;
const isListed = (list: Readonly<Record<string, readonly number[]>>, { about, index }: Step) =>
  list[about]?.includes(index) ?? false;

function motifShown({ motif, sliders = {}, templates }: EditorState): EditorMotif {
  const [param1 = 0, param2 = 0] = Object.values(sliders);
  return { name: motif, param1, param2, templates: templates ?? null };
}
const readMotif = ({ file, tile }: Step, state: EditorState) => importMotif(file, tile, motifShown(state));

const customTemplates = (motif: Motif): readonly CustomTemplate[] =>
  motif.kind === 'custom' ? motif.templates : [];
const rangesOf = (kind: Motif['kind'], shape: TileShape): readonly ParameterRange[] =>
  kind === 'none' || kind === 'infer' || kind === 'custom'
    ? []
    : Object.values(MOTIF_PARAMETERS[kind](shapeEdges(shape).length));

/** Hovering over a motif in the list draws it with the exact defaults, which the sliders would round. */
function motifHovered({ action, shape }: Step, state: EditorState): EditorMotif {
  const name = defined(action.name, 'motif');
  const shown = { ...motifShown(state), name };
  const [first, second] = rangesOf(MOTIF_KINDS[name], shape);
  if (name === state.motif || !first || !second) return shown;
  return { ...shown, param1: first.initial, param2: second.initial };
}

describe('the strands in every state', () => {
  test.each(sessions)('$about', ({ steps }) => {
    for (const step of steps) {
      const { action, state, palette, placed = [], file, tile, where } = step;
      const differs = isListed(OUT_OF_STEP, step);
      const compare = (def: TileDef, wanted: EditorState['strands']) => {
        const check = () => expectEditorStrands(isDrawn(def) ? generateStrands(def) : [], wanted, where);
        if (differs) expect(check, `${where} is listed as different`).toThrow();
        else check();
      };
      if (state && !failed(step)) {
        const motif = action.do === 'hoverMotif' ? motifHovered(step, state) : motifShown(state);
        const def = importMotif(file, tile, motif);
        compare(def, state.strands);
        if (!differs && !isListed(STALE_WARNING, step)) {
          const isInside = !isDrawn(def) || strandsInside(def.shape, generateStrands(def));
          expect(isInside === state.outsideWarning, where).toBe(isListed(WARNING_CHANGED, step));
          expect(state.canConfirm, where).toBe(!state.outsideWarning);
        }
      }
      if (action.do === 'confirm' && palette?.motif) {
        const def = importMotif(file, tile, palette.motif);
        compare(def, palette.strands);
        // The copies are always drawn again, so they are right even if the palette keeps an old order.
        const copiesDiffer = differs && step.about === UNEQUAL;
        for (const copy of copiesDiffer ? [] : placed) {
          expect(copy.motif, where).toEqual(palette.motif);
          expectEditorStrands(isDrawn(def) ? generateStrands(def) : [], copy.strands, where);
        }
      }
    }
  });

  test('none, where the legacy app threw because the motif has no such strand', () => {
    const undrawable = stepsBy('pickMotif', 'motif').filter(failed);
    const drawn = undrawable.map((step) => [
      step.state?.motif,
      step.state && generateStrands(readMotif(step, step.state)).length,
    ]);
    // Hankin itself can be drawn. There it was the list of motifs that was broken.
    expect(drawn).toEqual([
      ['Extended Rosette', 0],
      ['Hankin', 4],
      ['Star', 0],
    ]);
  });
});

interface RecordedShape {
  /** x, y, interior angle. */
  readonly vertices: readonly (readonly [number, number, number])[];
  readonly isRegular: boolean;
}

describe('what the editor offers', () => {
  test('motifs that suit the tile', () => {
    let inferSwitch = false;
    let offers = 0;
    for (const { action, offered, shape, where, index } of allSteps) {
      if (index === 0) inferSwitch = false;
      if (action.do === 'inferSwitch') inferSwitch = action.on ?? false;
      if (!offered) continue;
      const kinds = offered.map((name) => MOTIF_KINDS[name]);
      expect(offeredMotifs(shape, { infer: inferSwitch }), where).toEqual(kinds);
      offers++;
    }
    expect(offers).toBe(25);
  });

  test('Star and rosettes for the shapes that the legacy app calls regular', () => {
    const { regular, typed, palettes } = recordedScenario<{
      readonly regular: readonly { readonly shape: RecordedShape }[];
      readonly typed: readonly { readonly shape?: RecordedShape }[];
      readonly palettes: readonly { readonly tiles: readonly RecordedShape[] }[];
    }>('shapes');
    const shapes = [
      ...regular.map(({ shape }) => shape),
      ...typed.flatMap(({ shape }) => (shape ? [shape] : [])),
      ...palettes.flatMap(({ tiles }) => tiles),
    ];
    const offers = shapes.map(({ vertices, isRegular }, i) => {
      const shape: TileShape = { kind: 'measured', vertices: vertices.map(([x, y]) => ({ x, y })) };
      const kinds = offeredMotifs(shape, { infer: true });
      const always = ['hankin', 'infer', 'custom'];
      expect(kinds, `shape ${i}`).toEqual(
        isRegular ? ['star', 'rosette', 'extendedRosette', ...always] : always,
      );
      return isRegular;
    });
    expect([offers.filter(Boolean).length, offers.length]).toEqual([27, 43]);
  });

  test('Star or Hankin for a tile without a motif', () => {
    const [session] = sessions.filter(({ about }) => about.startsWith('a tile with no motif opens on'));
    // The session ends by giving tile 1 a motif.
    const opened = session?.steps.filter(({ action }) => action.do === 'open').slice(0, -1) ?? [];
    expect(opened.map(({ shape }) => openingMotif(shape))).toEqual(
      opened.map(({ state }) => state && MOTIF_KINDS[state.motif]),
    );
    expect(opened).toHaveLength(6);
  });

  test('default settings', () => {
    const chosen = stepsBy('motif', 'pickMotif').filter((step) => !failed(step));
    let compared = 0;
    for (const { state, shape, where, ...step } of chosen) {
      // The sliders are missing for an inferred motif, and wrong once the list of motifs is broken.
      if (!state || (state.motif === 'Hankin' && state.sliders && 'Depth' in state.sliders)) continue;
      const motif = defaultMotif(MOTIF_KINDS[state.motif], shape);
      const { kind, ...settings } = motif;
      if (kind === 'custom') {
        const shown = customTemplates(readMotif({ ...step, state, shape, where }, state).motif);
        expect(shown, where).toHaveLength(1);
        const [first] = customTemplates(motif);
        expectTemplate(shape, defined(first, 'template'), defined(shown[0], 'template'), where);
      } else {
        expect(Object.values(settings), where).toEqual(Object.values(state.sliders ?? {}));
      }
      compared++;
    }
    expect(compared).toBe(14);
  });

  test('slider values that are rounded and kept within the range', () => {
    let compared = 0;
    for (const { action, state, shape, where } of stepsBy('sliderText', 'slider')) {
      if (!state) continue;
      const which = defined(action.which, 'slider') - 1;
      const range = defined(rangesOf(MOTIF_KINDS[state.motif], shape)[which], 'range');
      const typed = Number.parseFloat(action.text ?? String(action.value));
      expect(snapToRange(range, typed), where).toBe(Object.values(state.sliders ?? {})[which]);
      compared++;
    }
    expect(compared).toBe(13);
  });
});

/** The one template that the form shows, before and after a step that changed it. */
interface Change {
  readonly action: EditorAction;
  readonly shape: TileShape;
  readonly before: CustomTemplate;
  readonly after: CustomTemplate;
  readonly where: string;
}

/**
 * A change applies every field of the form, so it does more than it says if the form didn't show the template
 * before. That is so for a template that was just added: it says mirrorNoCrop but is drawn like mirrorCrop.
 */
const formShows = ({ form }: EditorState, template: EditorTemplate): boolean =>
  form?.edges === template.edges &&
  form.symmetry === template.symmetry &&
  template.isCropped === (template.symmetry === 'mirrorCrop');

function changesBy(...names: readonly string[]): readonly Change[] {
  return stepsBy(...names).flatMap((step): Change[] => {
    const { action, state, previous, errors, shape, where } = step;
    const selected = state?.form?.selected[0];
    if (!state || !previous || errors || selected === undefined || state.form?.selected.length !== 1)
      return [];
    const template = previous.templates?.[selected];
    if (previous.form?.selected[0] !== selected || !template || !formShows(previous, template)) return [];
    const before = defined(customTemplates(readMotif(step, previous).motif)[selected], 'template');
    const after = defined(customTemplates(readMotif(step, state).motif)[selected], 'template');
    return [{ action, shape, before, after, where }];
  });
}

/** Control points are compared where they are on the tile. */
function expectTemplate(shape: TileShape, actual: CustomTemplate, wanted: CustomTemplate, where: string) {
  const sides = shapeEdges(shape).length;
  expect(edgePairs(actual.edges, sides), where).toEqual(edgePairs(wanted.edges, sides));
  expect(actual.symmetry, where).toBe(wanted.symmetry);
  expect(actual.startOffset, where).toBeCloseTo(wanted.startOffset, 6);
  expect(actual.endOffset, where).toBeCloseTo(wanted.endOffset, 6);
  expect(actual.controlPoints, where).toHaveLength(wanted.controlPoints.length);
  wanted.controlPoints.forEach((point, i) => {
    const { x, y } = apply(templateFrame(shape, wanted), point);
    const mine = apply(templateFrame(shape, actual), defined(actual.controlPoints[i], 'control point'));
    expectPoint(mine, [x, y], 1e-6, `${where} control point ${i}`);
  });
}

function requestedEdges(action: EditorAction, sides: number): CustomTemplate['edges'] {
  if (action.text === undefined) {
    const [interval, start, span] = [action.interval, action.start, action.span].map((typed) =>
      Number.parseInt(typed ?? '', 10),
    );
    return {
      kind: 'every',
      interval: defined(interval, 'interval'),
      start: defined(start, 'start'),
      span: defined(span, 'span'),
    };
  }
  const list: readonly (readonly [number, number, unknown?])[] = JSON.parse(action.text);
  return {
    kind: 'manual',
    pairs: list.map(([start, end, flipped]) => ({
      start: edgeIndex(start, sides),
      end: edgeIndex(end, sides),
      flipped: Boolean(flipped),
    })),
  };
}

describe('editing a Custom motif', () => {
  test('changing the number of control points', () => {
    const changes = changesBy('controlPoints');
    expect(changes).toHaveLength(19);
    let several = 0;
    for (const { action, shape, before, after, where } of changes) {
      const firstAdded = before.controlPoints.length;
      if (after.controlPoints.length - firstAdded > 1) several++;
      // The legacy app puts points that are added together on top of each other.
      const frame = templateFrame(shape, after);
      const controlPoints = after.controlPoints.map((point, i) => {
        const steps = Math.max(0, i - firstAdded);
        const { x, y } = apply(frame, point);
        return apply(invert(frame), { x: x - 10 * steps, y: y + 10 * steps });
      });
      const wanted = { ...after, controlPoints };
      expectTemplate(shape, withControlPointCount(shape, before, Number(action.value)), wanted, where);
    }
    expect(several).toBeGreaterThan(0);
  });

  test('adding several control points at once gives the same as adding them one by one', () => {
    const shape: TileShape = { kind: 'regular', sides: 8 };
    const [template] = customTemplates(defaultMotif('custom', shape));
    const one = defined(template, 'template');
    const several = withControlPointCount(shape, one, 4);
    const oneByOne = [2, 3, 4].reduce((t, count) => withControlPointCount(shape, t, count), one);
    expectTemplate(shape, several, oneByOne, 'four points');
    const places = several.controlPoints.map((point) => apply(templateFrame(shape, several), point));
    places.forEach(({ x, y }, i) => {
      expectPoint({ x, y }, [-20 - 10 * i, 10 + 10 * i], 1e-6, `point ${i}`);
    });
  });

  test('changing where strands start, which leaves the control points where they are', () => {
    const changes = changesBy('startOffset', 'edgeRule', 'edgeList');
    expect(changes).toHaveLength(31);
    for (const { action, shape, before, after, where } of changes) {
      const to =
        action.do === 'startOffset'
          ? { startOffset: Number(action.value) }
          : { edges: requestedEdges(action, shapeEdges(shape).length) };
      expectTemplate(shape, moveTemplateStart(shape, before, to), after, where);
    }
  });

  test('adding a template', () => {
    const added = stepsBy('addTemplate').filter(({ state }) => state);
    expect(added).toHaveLength(8);
    for (const step of added) {
      const { motif } = readMotif(step, defined(step.state, 'state'));
      const last = defined(customTemplates(motif).at(-1), 'template');
      expectTemplate(step.shape, addedTemplate(step.shape), last, step.where);
    }
  });
});

describe('a tile with unequal sides', () => {
  // Control points are fractions of an edge. The legacy app stores them in px, and to get fractions it divides
  // by the length of the start edge in the form, which belongs to the template that was selected last. So its
  // other templates grow or shrink when that selection changes, and Confirm saves them in that state. Here
  // every template is measured by its own start edge and nothing else.
  const steps = allSteps.filter(({ about, state }) => about === UNEQUAL && state);
  const drawnBy = (index: number) => defined(steps.find((s) => s.index === index)?.state, `state ${index}`);

  test('the legacy strands of a template depend on which one is selected', () => {
    const { templates: before, strands: small } = drawnBy(8);
    const { templates: after, strands: large } = drawnBy(10);
    expect(before?.[1]).toEqual(after?.[1]);
    expect(small[1]?.corners).toEqual([
      [-19.999987, 19.999998],
      [19.999987, 19.999998],
    ]);
    expect(large[1]?.corners).toEqual([
      [8.749985, 9.999987],
      [-8.749985, 9.999987],
    ]);
  });

  test('here they go through the control points, whatever is selected', () => {
    for (const { state, ...rest } of steps) {
      if (!state) continue;
      const { shape, motif } = readMotif({ ...rest, state }, state);
      customTemplates(motif).forEach((template, t) => {
        if (template.symmetry !== 'mirrorTruncate') return;
        const wanted = defined(state.templates?.[t], 'template').points;
        const drawn = generateStrands({ id: tileDefId('tile'), shape, motif }).filter(
          (strand) => strand.template === t,
        );
        expect(drawn.length).toBeGreaterThan(0);
        for (const strand of drawn) {
          wanted.forEach((at, i) => {
            expectPoint(defined(strand.vertices[i + 1], 'corner'), at, 1e-4, `${rest.where} template ${t}`);
          });
        }
      });
    }
  });

  test('measuring by the start edge in the form instead gives the legacy strands', () => {
    let rescaled = 0;
    for (const { state, ...rest } of steps) {
      if (!state?.form || rest.index === 14) continue; // Confirm and reopening keep the strands of step 12.
      const def = readMotif({ ...rest, state }, state);
      const lines = shapeEdges(def.shape);
      const lengthAt = (start: number) =>
        edgeLengthOf(defined(lines[edgeIndex(start, lines.length)], 'edge'));
      // Selecting a template changes the form, but the drawing only follows at the next change.
      const inForm = rest.action.do === 'selectTemplate' ? rest.previous?.form : state.form;
      const divisor = lengthAt(Number(inForm?.start));
      const templates = customTemplates(def.motif).map((template, t) => {
        const own = lengthAt(defined(state.templates?.[t], 'template').startEdge);
        if (own !== divisor) rescaled++;
        const controlPoints = template.controlPoints.map(({ x, y }) => ({
          x: (x * own) / divisor,
          y: (y * own) / divisor,
        }));
        return { ...template, controlPoints };
      });
      const legacy = generateStrands({ ...def, motif: { kind: 'custom', templates } });
      expectEditorStrands(legacy, state.strands, rest.where);
    }
    expect(rescaled).toBeGreaterThan(0);
  });
});
