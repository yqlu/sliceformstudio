import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined, edgeIndex, tileDefId } from '../../../src/core/brand.ts';
import { apply, invert } from '../../../src/core/geometry/space.ts';
import type { CustomTemplate, TileShape } from '../../../src/core/model/tile.ts';
import { edgePairs } from '../../../src/core/pattern/customTemplate.ts';
import { generateStrands } from '../../../src/core/pattern/generate.ts';
import { addedTemplate, firstTemplate } from '../../../src/core/pattern/newTemplate.ts';
import { edgesSummary, offsetsSummary } from '../../../src/editor/motif/summaries.ts';
import {
  changeRule,
  changeTemplates,
  handleFrame,
  moveControlPoint,
  pairsText,
  shared,
  toList,
  toRule,
} from '../../../src/editor/motif/templates.ts';
import { expectPoint } from '../../support/compare.ts';

const DODECAGON: TileShape = { kind: 'regular', sides: 12 };
const ruled = (interval: number, start: number, span: number): CustomTemplate => ({
  ...firstTemplate(DODECAGON),
  edges: { kind: 'every', interval, start, span },
});
const listed = (...pairs: readonly (readonly [number, number, boolean?])[]): CustomTemplate => ({
  ...addedTemplate(DODECAGON),
  edges: {
    kind: 'manual',
    pairs: pairs.map(([start, end, flipped = false]) => ({
      start: edgeIndex(start, 12),
      end: edgeIndex(end, 12),
      flipped,
    })),
  },
});
const strandsOf = (template: CustomTemplate, shape = DODECAGON) =>
  generateStrands({ id: tileDefId('tile'), shape, motif: { kind: 'custom', templates: [template] } });

test('what several have in common', () => {
  expect(shared([1, 1, 1], (x) => x)).toBe(1);
  expect(shared([1, 2], (x) => x)).toBeNull();
  expect(shared([], (x) => x)).toBeNull();
  expect(shared([0, 0], (x) => x)).toBe(0);
});

test('only the chosen ones are changed, and only in what was changed', () => {
  const templates = [ruled(1, 0, 2), ruled(3, 1, 4), ruled(2, 0, 5)];
  const changed = changeTemplates(templates, [0, 1], (it) => changeRule(DODECAGON, it, { span: 3 }));
  expect(changed.map(({ edges }) => edges)).toEqual([
    ruled(1, 0, 3).edges,
    ruled(3, 1, 3).edges,
    ruled(2, 0, 5).edges,
  ]);
  expect(changed[2]).toBe(templates[2]);
  const list = listed([0, 1]);
  expect(changeRule(DODECAGON, list, { span: 3 })).toBe(list);
});

describe('from a rule to a list and back', () => {
  test('any rule comes back with the same edges', async () => {
    const number = (min: number, max: number) => fc.integer({ min, max });
    await fc.assert(
      fc.property(number(1, 12), number(0, 11), number(1, 11), (interval, start, span) => {
        const list = toList(DODECAGON, ruled(interval, start, span));
        const again = toRule(DODECAGON, list);
        expect(edgePairs(again.edges, 12)).toEqual(edgePairs(list.edges, 12));
        expect(strandsOf(again).map(({ vertices }) => vertices)).toEqual(
          strandsOf(list).map(({ vertices }) => vertices),
        );
      }),
    );
  });

  test('a list that follows no rule keeps its first strand', () => {
    expect(toRule(DODECAGON, listed([4, 1], [2, 9])).edges).toEqual(ruled(12, 4, 9).edges);
    expect(toRule(DODECAGON, listed([0, 0])).edges).toEqual(ruled(12, 0, 12).edges);
  });

  test('as text', () => {
    const { edges } = listed([0, 1], [3, 2, true]);
    expect(edges.kind === 'manual' && pairsText(edges.pairs)).toBe('[[0,1],[3,2,true]]');
  });
});

describe('control points are shown on the first strand', () => {
  const cases: readonly (readonly [string, CustomTemplate])[] = [
    ['by a rule', { ...ruled(2, 3, 4), startOffset: 0.2 }],
    ['from a list', { ...listed([5, 7], [0, 1]), startOffset: -0.3 }],
    ['flipped', { ...listed([5, 7, true]), startOffset: 0.2 }],
  ];
  test.each(cases)('%s', (_, template) => {
    const truncated: CustomTemplate = { ...template, symmetry: 'none' };
    const [strand] = strandsOf(truncated).filter(
      ({ start }) => start.edge === (template.edges.kind === 'every' ? 3 : 5),
    );
    const frame = handleFrame(DODECAGON, truncated);
    const [corner] = defined(strand, 'strand').vertices.slice(1);
    expectPoint(
      apply(frame, defined(truncated.controlPoints[0], 'point')),
      corner ? [corner.x, corner.y] : [0, 0],
      1e-4,
      'corner',
    );
    expectPoint(
      apply(frame, { x: 0, y: 0 }),
      [strand?.start.point.x ?? 0, strand?.start.point.y ?? 0],
      1e-4,
      'start',
    );

    const moved = moveControlPoint(DODECAGON, truncated, 0, { x: 7, y: -9 });
    expectPoint(
      apply(handleFrame(DODECAGON, moved), defined(moved.controlPoints[0], 'point')),
      [7, -9],
      1e-9,
      'moved',
    );
    expect(apply(invert(frame), { x: 7, y: -9 }).x).toBeCloseTo(moved.controlPoints[0]?.x ?? 0);
  });
});

test('what folded settings say about themselves', () => {
  expect(edgesSummary([ruled(1, 0, 2)], 12)).toBe('every edge, span 2');
  expect(edgesSummary([ruled(2, 0, 2)], 12)).toBe('every other edge, span 2');
  expect(edgesSummary([ruled(3, 0, 2)], 12)).toBe('every 3rd edge, span 2');
  expect(edgesSummary([ruled(4, 0, 2)], 12)).toBe('every 4th edge, span 2');
  expect(edgesSummary([ruled(12, 5, 2)], 12)).toBe('edge 5, span 2');
  expect(edgesSummary([listed([0, 1])], 12)).toBe('[[0,1]]');
  expect(edgesSummary([ruled(1, 0, 2), ruled(1, 0, 3)], 12)).toBe('Mixed');
  const offsets = (startOffset: number, endOffset: number) => ({ ...ruled(1, 0, 2), startOffset, endOffset });
  expect(offsetsSummary([offsets(0, 0)])).toBe('none');
  expect(offsetsSummary([offsets(0.2, -0.1)])).toBe('0.2 and -0.1');
  expect(offsetsSummary([offsets(0.2, 0), offsets(0.1, 0)])).toBe('Mixed');
});
