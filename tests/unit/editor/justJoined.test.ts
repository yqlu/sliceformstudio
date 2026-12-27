import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { defined, edgeIndex, tileDefId } from '../../../src/core/brand.ts';
import { identity } from '../../../src/core/geometry/space.ts';
import { type EdgeRef, EMPTY_DESIGN } from '../../../src/core/model/design.ts';
import { indexDesign } from '../../../src/core/model/designIndex.ts';
import type { TileDef } from '../../../src/core/model/tile.ts';
import { isJustJoined, setJustJoined, whenJoinReacts } from '../../../src/editor/canvas/justJoined.ts';
import { DOUBLE_CLICK } from '../../../src/editor/canvas/PointerInput.ts';
import { mustRun } from '../../support/commands.ts';
import { idSource } from '../../support/compare.ts';

const SQUARE: TileDef = {
  id: tileDefId('square'),
  shape: { kind: 'regular', sides: 4 },
  motif: { kind: 'none' },
};
const newId = idSource('new');
const apart = mustRun(
  { ...EMPTY_DESIGN, palette: [SQUARE] },
  { kind: 'placeTile', def: SQUARE.id, at: identity() },
  newId,
);
const fixed: EdgeRef = {
  tile: defined(apart.groups[0]?.tiles[0], 'tile').id,
  edge: edgeIndex(1, 4),
};
const joined = indexDesign(
  mustRun(apart, { kind: 'joinEdges', fixed, moving: { def: SQUARE.id, edge: edgeIndex(3, 4) } }, newId),
);
const partner = defined(joined.partner(fixed), 'partner').edge;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  setJustJoined(null);
  vi.useRealTimers();
});

test('a new join reacts as soon as a click there can’t be the second half of a double click', () => {
  const reacts = vi.fn();
  const stop = whenJoinReacts(reacts);
  setJustJoined(fixed);
  vi.advanceTimersByTime(DOUBLE_CLICK - 1);
  expect([isJustJoined(joined, fixed), isJustJoined(joined, partner)]).toEqual([true, true]);
  expect(reacts).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect([isJustJoined(joined, fixed), isJustJoined(joined, partner)]).toEqual([false, false]);
  expect(reacts).toHaveBeenCalledOnce();
  stop();
});

test('it does so at once when the mouse has left it, and each join has its own time', () => {
  const reacts = vi.fn();
  const stop = whenJoinReacts(reacts);
  setJustJoined(fixed);
  setJustJoined(null);
  expect(isJustJoined(joined, fixed)).toBe(false);
  vi.advanceTimersByTime(DOUBLE_CLICK - 100);
  setJustJoined(fixed);
  vi.advanceTimersByTime(DOUBLE_CLICK - 1);
  expect(isJustJoined(joined, fixed)).toBe(true);
  expect(reacts).not.toHaveBeenCalled();
  stop();
  vi.advanceTimersByTime(DOUBLE_CLICK);
  expect(reacts).not.toHaveBeenCalled();
});

test('it is over if undo has taken the join back', () => {
  setJustJoined(fixed);
  expect(isJustJoined(indexDesign(apart), fixed)).toBe(false);
});
