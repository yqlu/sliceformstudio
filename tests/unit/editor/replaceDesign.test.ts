import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { defined } from '../../../src/core/brand.ts';
import { EMPTY_DESIGN } from '../../../src/core/model/design.ts';
import { keeper } from '../../../src/editor/files/keepWork.ts';
import { keptDesigns } from '../../../src/editor/files/keptDesigns.ts';
import { replaceDesign } from '../../../src/editor/files/replaceDesign.ts';
import { editorStore } from '../../../src/editor/store/editorStore.ts';
import { fakeBrowser } from '../../support/fakeBrowser.ts';
import { EXACT_TILES } from '../../support/randomCommands.ts';

const TRIANGLE = defined(EXACT_TILES[0], 'triangle');
const now = editorStore.getState;
const openMoon = () => replaceDesign(() => now().open(EMPTY_DESIGN, 'moon'));

let stop = () => {};
beforeEach(() => {
  fakeBrowser();
  vi.stubGlobal('location', { search: '' });
  now().open(EMPTY_DESIGN, 'star');
  stop = keeper.start();
});
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
});

test('someone who opens another design learns that this one is kept', async () => {
  now().run({ kind: 'addTileDef', def: TRIANGLE });
  await openMoon();
  expect(now().fileName).toBe('moon');
  expect(now().notice?.text).toBe('You can find the previous “star” under Open.');
  expect(keptDesigns().map(({ name }) => name)).toEqual(['star']);
});

test('but not if nothing was left of it to keep', async () => {
  now().run({ kind: 'addTileDef', def: TRIANGLE });
  now().run({ kind: 'deleteTileDef', def: TRIANGLE.id });
  await openMoon();
  expect(now()).toMatchObject({ fileName: 'moon', notice: null });
  expect(keptDesigns()).toEqual([]);
});
