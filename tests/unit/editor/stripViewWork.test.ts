// Tracing, finding the pieces of strips and outlining them take about 50 ms each in a large design. So none of it may happen
// without a need, or twice.
import { beforeEach, expect, test, vi } from 'vitest';
import { defined, hexColor } from '../../../src/core/brand.ts';
import type { Design } from '../../../src/core/model/design.ts';
import { outlinePieces, piecesOf } from '../../../src/core/trace/outline.ts';
import { paintStrip } from '../../../src/core/trace/paint.ts';
import { traceDesign } from '../../../src/core/trace/traceDesign.ts';
import { drawingAhead, stripsOf, stripViewOf } from '../../../src/editor/tracing/stripView.ts';
import { mustRun } from '../../support/commands.ts';
import { idSource, openExact } from '../../support/compare.ts';

vi.mock('../../../src/core/trace/traceDesign.ts', { spy: true });
vi.mock('../../../src/core/trace/outline.ts', { spy: true });

/** What was done since this was asked the last time. The designs here have one group, so each of it is done once. */
function work(): readonly string[] {
  const done = [
    ...vi.mocked(traceDesign).mock.calls.map(() => 'traced'),
    ...vi.mocked(piecesOf).mock.calls.map(() => 'pieces'),
    ...vi.mocked(outlinePieces).mock.calls.map(() => 'outlines'),
  ];
  vi.clearAllMocks();
  return done;
}
const withSettings = (design: Design, settings: Partial<Design['settings']>): Design =>
  mustRun(design, { kind: 'setSettings', settings }, idSource());

let design: Design;
beforeEach(() => {
  design = openExact('gallery/girih_ii');
  vi.clearAllMocks();
});

test('3D and the list of colors need no outlines', () => {
  const { strips, colors, traced } = stripsOf(design);
  expect(colors.at(-1)?.strips).toHaveLength(strips.length);
  expect(traced).toHaveLength(1);
  expect(work()).toEqual(['traced']);
  // React lists the properties of all that it draws while the app is developed. That isn't asking for them.
  expect(Object.keys(defined(strips[0], 'strip'))).not.toContain('drawn');
  expect({ ...strips[0], ...stripsOf(design) }).toBeDefined();
  expect(work()).toEqual([]);
  // But whoever asks gets them, for all strips at once.
  expect(defined(strips[0], 'strip').drawn.path).toMatch(/^M/);
  expect(defined(strips.at(-1), 'strip').drawn.box).not.toBeNull();
  expect(work()).toEqual(['pieces', 'outlines']);
});

test('Strips needs all of it, once, and what was done for 3D counts', () => {
  stripsOf(design);
  work();
  const view = stripViewOf(design);
  expect(view.box).not.toBeNull();
  expect(work()).toEqual(['pieces', 'outlines']);
  expect(stripViewOf(design)).toBe(view);
  expect(stripsOf(design)).toBe(view);
  expect(work()).toEqual([]);
});

test('another width only needs new outlines, and a color or height nothing', () => {
  stripViewOf(design);
  work();
  const wider = withSettings(design, { thickness: 9 });
  stripViewOf(wider);
  expect(work()).toEqual(['outlines']);
  const higher = withSettings(wider, { stripHeight: 50 });
  const { strips, traced } = stripViewOf(higher);
  expect(work()).toEqual([]);
  const colors = paintStrip(higher.colors, traced, defined(strips[0], 'strip').ref, {
    color: hexColor('#F44336'),
  });
  const withPaint = mustRun(higher, { kind: 'setColors', colors }, idSource());
  // The command itself looks at the strips, too.
  work();
  const painted = stripViewOf(withPaint);
  expect(painted.strips[0]).toMatchObject({ color: '#F44336', drawn: { outline: strips[0]?.drawn.outline } });
  expect(work()).toEqual([]);
});

test('the views before and after another width don’t push each other out', () => {
  const [before, after] = [stripViewOf(design), stripViewOf(withSettings(design, { thickness: 9 }))];
  const pathIn = ({ strips }: typeof before, i: number) => defined(strips[i], 'strip').drawn.path;
  expect(pathIn(before, 0)).not.toBe(pathIn(after, 0));
  work();
  for (let i = 1; i < 4; i++) expect(pathIn(before, i)).not.toBe(pathIn(after, i));
  expect(work()).toEqual([]);
});

test('what Strips will need can be done ahead, in two parts', () => {
  stripsOf(design);
  work();
  expect(
    drawingAhead(design).map((part) => {
      part();
      return work();
    }),
  ).toEqual([['pieces'], ['outlines']]);
  stripViewOf(design);
  expect(work()).toEqual([]);
});
