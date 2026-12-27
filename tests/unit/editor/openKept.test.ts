import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { defined } from '../../../src/core/brand.ts';
import { compactText } from '../../../src/core/file/compactText.ts';
import { EMPTY_DESIGN } from '../../../src/core/model/design.ts';
import { keeper } from '../../../src/editor/files/keepWork.ts';
import { keepDesign, keptDesigns } from '../../../src/editor/files/keptDesigns.ts';
import { openKept } from '../../../src/editor/files/openKept.ts';
import { editorStore } from '../../../src/editor/store/editorStore.ts';
import { type FakeLocks, fakeBrowser } from '../../support/fakeBrowser.ts';
import { EXACT_TILES } from '../../support/randomCommands.ts';

const [TRIANGLE, SQUARE] = [defined(EXACT_TILES[0], 'triangle'), defined(EXACT_TILES[1], 'square')];
const now = editorStore.getState;
const names = () => keptDesigns().map(({ name }) => name);

/** The name is the id, too. */
const keep = (name: string, changedAt: number, text = compactText({ ...EMPTY_DESIGN, palette: [SQUARE] })) =>
  keepDesign({ id: name, name, changedAt, isSaved: false, template: null, text });
const open = (name: string) => openKept({ id: name, name });

let stop = () => {};
let locks: FakeLocks;
beforeEach(() => {
  ({ locks } = fakeBrowser());
  vi.stubGlobal('location', { search: '' });
  now().open(EMPTY_DESIGN, 'mine');
  stop = keeper.start();
});
afterEach(() => {
  stop();
  now().open(EMPTY_DESIGN, 'none');
  vi.unstubAllGlobals();
});

describe('a kept design', () => {
  test('opens even if it is the oldest one and has to make room for the design at hand', async () => {
    for (let i = 0; i < 13; i++) keep(`old ${i}`, i);
    now().run({ kind: 'addTileDef', def: TRIANGLE });
    await open('old 0');
    expect(now()).toMatchObject({ fileName: 'old 0', design: { palette: [{ shape: SQUARE.shape }] } });
    await vi.waitFor(() => expect(names()).not.toContain('old 1'));
    expect(names()).toEqual(expect.arrayContaining(['mine', 'old 0', 'old 2']));
  });

  test('opens like that in a browser without locks, too', async () => {
    vi.stubGlobal('navigator', {});
    for (let i = 0; i < 13; i++) keep(`old ${i}`, i);
    now().run({ kind: 'addTileDef', def: TRIANGLE });
    await open('old 0');
    expect(now()).toMatchObject({ fileName: 'old 0', keptAs: null });
  });

  test('is only claimed while it is open', async () => {
    keep('one', 1);
    keep('two', 2);
    await open('one');
    expect(now().keptAs).toBe('one');
    expect(locks.held).toEqual(['sliceform-studio/design/one']);
    await open('two');
    expect(locks.held).toEqual(['sliceform-studio/design/two']);
    now().open(EMPTY_DESIGN, 'other');
    await vi.waitFor(() => expect(locks.held).toEqual([]));
  });

  test('that can’t be opened is claimed by nobody', async () => {
    keep('broken', 1, '{"version": 0.3}');
    await open('broken');
    expect(now().notice?.text).toContain('“broken” is damaged');
    await open('gone');
    expect(now().notice?.text).toContain('“gone” is no longer found in this browser.');
    expect(now().fileName).toBe('mine');
    await vi.waitFor(() => expect(locks.held).toEqual([]));
  });

  test('that another tab works on opens as a copy', async () => {
    keep('one', 1);
    locks.held.push('sliceform-studio/design/one');
    await open('one');
    expect(now()).toMatchObject({ fileName: 'one', keptAs: null });
    expect(now().notice?.text).toContain('“one” is open in another tab');
  });
});
