import { expect, test, vi } from 'vitest';
import { outlinePieces, piecesOf } from '../../../src/core/trace/outline.ts';
import { recolorStrips } from '../../../src/core/trace/recolor.ts';
import { traceDesign } from '../../../src/core/trace/traceDesign.ts';
import { stripViewOf } from '../../../src/editor/tracing/stripView.ts';
import { mustRun } from '../../support/commands.ts';
import { idSource, openExact } from '../../support/compare.ts';

vi.mock('../../../src/core/trace/traceDesign.ts', { spy: true });
vi.mock('../../../src/core/trace/outline.ts', { spy: true });
vi.mock('../../../src/core/trace/recolor.ts', { spy: true });

const error = new Error('broken on purpose');
const fail = (): never => {
  throw error;
};

test.each([
  ['tracing', () => vi.mocked(traceDesign).mockImplementationOnce(fail)],
  ['finding the pieces', () => vi.mocked(piecesOf).mockImplementationOnce(fail)],
  ['outlining', () => vi.mocked(outlinePieces).mockImplementationOnce(fail)],
  ['coloring', () => vi.mocked(recolorStrips).mockImplementationOnce(fail)],
])('if %s fails, there are no strips, until the design is another one', (_, breakIt) => {
  const complain = vi.spyOn(console, 'error').mockImplementation(() => {});
  breakIt();
  const design = openExact('gallery/girih_ii');
  const view = stripViewOf(design);
  expect(view).toEqual({
    design,
    traced: [],
    surfaces: [],
    strips: [],
    colors: [{ color: null, strips: [] }],
    box: null,
    hasFailed: true,
  });
  // All that is drawn asks for the strips, so they aren't tried again and again.
  expect(stripViewOf(design)).toBe(view);
  expect(complain.mock.calls).toEqual([[error]]);
  complain.mockRestore();

  const empty = mustRun(design, { kind: 'clearCanvas' }, idSource('new'));
  expect(stripViewOf(empty)).toMatchObject({ design: empty, strips: [], hasFailed: false });
  const { strips, hasFailed } = stripViewOf(openExact('gallery/girih_ii'));
  expect(hasFailed).toBe(false);
  expect(strips.length).toBeGreaterThan(0);
});
