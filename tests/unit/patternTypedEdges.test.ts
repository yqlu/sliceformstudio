import { describe, expect, test } from 'vitest';
import { defined, degrees, tileDefId } from '../../src/core/brand.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import type { CustomTemplate, TileShape } from '../../src/core/model/tile.ts';
import { edgePairs, moveTemplateStart, templateFrame } from '../../src/core/pattern/customTemplate.ts';
import { generateStrands } from '../../src/core/pattern/generate.ts';
import { typedPairs } from '../../src/core/pattern/typedEdges.ts';
import { openText } from '../support/compare.ts';
import type { EditorSession } from '../support/pattern.ts';
import { corpusText, recordedScenario } from '../support/recordings.ts';

interface TypedStep {
  readonly where: string;
  readonly shape: TileShape;
  readonly rule: { readonly interval: string; readonly start: string; readonly span: string };
  /** Only when a list was typed. */
  readonly text: string | undefined;
  /** What the legacy app wrote to the console, or null. */
  readonly error: string | null;
  /** The pairs that the template on show has afterwards. */
  readonly pairs: readonly (readonly (number | boolean)[])[];
}

const steps = (['motifs-custom', 'pattern-editor'] as const).flatMap((recording) =>
  recordedScenario<EditorSession[]>(recording).flatMap(({ about, start, slfm, steps }) => {
    const text = 'design' in start ? corpusText(start.design) : defined(slfm, 'palette');
    const { palette } = openText(text).design;
    let tile = 0;
    return steps.flatMap(({ action, state, errors }, i): TypedStep[] => {
      if (action.do === 'open') tile = defined(action.tile, 'tile');
      const selected = state?.form?.selected[0];
      const isTyped = action.do === 'edgeRule' || action.do === 'edgeList';
      if (!isTyped || !state || selected === undefined) return [];
      return [
        {
          where: `${about}, step ${i}`,
          shape: defined(palette[tile], 'definition').shape,
          rule: { interval: action.interval ?? '', start: action.start ?? '', span: action.span ?? '' },
          text: action.text,
          error: errors?.[0] ?? null,
          pairs: defined(state.templates?.[selected], 'template').applicableEdges,
        },
      ];
    });
  }),
);
const sidesOf = (shape: TileShape) => shapeEdges(shape).length;
const wrapped = (edge: number | boolean | undefined, sides: number) =>
  ((Number(edge) % sides) + sides) % sides;

const expectPairs = (edges: CustomTemplate['edges'], { where, shape, pairs }: TypedStep) => {
  const sides = sidesOf(shape);
  expect(edgePairs(edges, sides), where).toEqual(
    pairs.map(([start, end, flipped]) => ({
      start: wrapped(start, sides),
      end: wrapped(end, sides),
      flipped: Boolean(flipped),
    })),
  );
};

test('every rule that the legacy app takes connects the recorded edges', () => {
  const typed = steps.filter(({ text, error }) => text === undefined && error === null);
  for (const step of typed) {
    // It only reads the whole number at the start of each field.
    const read = (field: keyof TypedStep['rule']) => Number.parseInt(step.rule[field], 10);
    const rule = {
      kind: 'every',
      interval: read('interval'),
      start: read('start'),
      span: read('span'),
    } as const;
    expectPairs(rule, step);
  }
  expect(typed).toHaveLength(25);
});

test('every list that was typed connects the recorded edges, or is refused', () => {
  let [accepted, refused] = [0, 0];
  for (const step of steps) {
    const { where, shape, text, error } = step;
    if (text === undefined) continue;
    const typed = typedPairs(text, sidesOf(shape));
    // Negative edge numbers in a list make the legacy app throw while it draws. Here they wrap around, as they
    // do in a rule.
    const throws = error?.startsWith('uncaught') ?? false;
    expect(typed.ok, where).toBe(error === null || throws);
    if (typed.ok) {
      accepted++;
      expectPairs(typed.value, step);
    } else {
      refused++;
    }
  }
  expect([accepted, refused]).toEqual([14, 7]);
});

describe('what is wrong with a typed', () => {
  test.each([
    ['[[0,1]', { kind: 'notJson' }],
    ['{"0":1}', { kind: 'notAList' }],
    ['[]', { kind: 'empty' }],
    ['[[0,1],[2]]', { kind: 'notAPair', index: 1 }],
    ['[[0,1],[2,3,true,4]]', { kind: 'notAPair', index: 1 }],
    ['[0,1]', { kind: 'notAPair', index: 0 }],
    ['[[0,1],[2,"3"]]', { kind: 'notWholeNumbers', index: 1 }],
    ['[[0,1e999]]', { kind: 'notWholeNumbers', index: 0 }],
  ])('list: %s', (text, error) => {
    expect(typedPairs(text, 6)).toEqual({ ok: false, error });
  });
});

describe('edges that no form lets through', () => {
  const hexagon: TileShape = { kind: 'regular', sides: 6 };
  const square: TileShape = { kind: 'regular', sides: 4 };
  const template = (edges: CustomTemplate['edges']): CustomTemplate => ({
    edges,
    startOffset: 0,
    endOffset: 0,
    symmetry: 'mirrorExtend',
    controlPoints: [{ x: 0.2, y: 0.4 }],
  });

  test('wrap around on a tile with fewer sides', () => {
    const typed = typedPairs('[[5,2]]', 6);
    if (!typed.ok) throw new Error('Refused');
    const motif = { kind: 'custom', templates: [template(typed.value)] } as const;
    const strandsOn = (shape: TileShape) => generateStrands({ id: tileDefId('tile'), shape, motif });
    expect(strandsOn(hexagon).map(({ start, end }) => [start.edge, end.edge])).toEqual([[5, 2]]);
    expect(strandsOn(square).map(({ start, end }) => [start.edge, end.edge])).toEqual([[1, 2]]);
  });

  test('a rule that starts nowhere has its control points on edge 0', () => {
    const rule = (start: number) => template({ kind: 'every', interval: 1, start, span: 1 });
    for (const start of [Number.NaN, 0.5, Number.POSITIVE_INFINITY]) {
      expect(templateFrame(square, rule(start))).toEqual(templateFrame(square, rule(0)));
      expect(() => moveTemplateStart(square, rule(start), { startOffset: 0.1 })).not.toThrow();
    }
  });

  test('rays from nowhere make no strands', () => {
    const motif = { kind: 'hankin', angle: degrees(60), offset: Number.NaN } as const;
    expect(generateStrands({ id: tileDefId('tile'), shape: square, motif })).toEqual([]);
  });
});
