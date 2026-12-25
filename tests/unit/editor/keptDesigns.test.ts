import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  type KeptDesign,
  keepDesign,
  keptDesigns,
  newKeptId,
  removeKept,
} from '../../../src/editor/files/keptDesigns.ts';
import { blockStorage, FakeStorage, fakeBrowser } from '../../support/fakeBrowser.ts';

const kept = (id: string, about: Partial<KeptDesign> = {}): KeptDesign => ({
  id,
  name: 'star',
  changedAt: 1000,
  isSaved: false,
  text: '{"version": 1,\n"palette": []}\n',
  ...about,
});

afterEach(() => vi.unstubAllGlobals());

describe('designs in the storage of the browser', () => {
  test('come back as they were, the last one first', () => {
    fakeBrowser();
    const [first, second] = [kept('a', { isSaved: true }), kept('b', { name: 'Ö "x"\ny', changedAt: 2000 })];
    keepDesign(first);
    keepDesign(second);
    expect(keptDesigns()).toEqual([second, first]);
    keepDesign({ ...first, changedAt: 3000 });
    expect(keptDesigns().map(({ id }) => id)).toEqual(['a', 'b']);
    removeKept('a');
    expect(keptDesigns()).toEqual([second]);
  });

  test('are twelve at most, and the oldest go first', () => {
    fakeBrowser();
    for (let i = 0; i < 15; i++) keepDesign(kept(`${i}`, { changedAt: i }));
    expect(keptDesigns().map(({ id }) => Number(id))).toEqual([14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
  });

  test('don’t mix with anything else that is stored there', () => {
    const { storage } = fakeBrowser();
    storage.setItem('theme', 'dark');
    storage.setItem('sliceform-studio/design/empty', '');
    storage.setItem('sliceform-studio/design/broken', '{"name": \n{}');
    storage.setItem('sliceform-studio/design/other', '[1, 2]\n{}');
    storage.setItem('sliceform-studio/design/unnamed', '{"changedAt": 5}\n{}');
    keepDesign(kept('a'));
    expect(keptDesigns()).toEqual([kept('a')]);
    expect(storage.getItem('theme')).toBe('dark');
  });

  test('stay as they were if there is no room for more', () => {
    fakeBrowser(new FakeStorage(500));
    expect(keepDesign(kept('a'))).toBe(true);
    expect(keepDesign(kept('b', { text: 'x'.repeat(500) }))).toBe(false);
    expect(keepDesign(kept('a', { text: 'x'.repeat(500) }))).toBe(false);
    expect(keptDesigns()).toEqual([kept('a')]);
  });

  test('are none where the browser stores nothing', () => {
    vi.stubGlobal('localStorage', undefined);
    blockStorage();
    expect(keepDesign(kept('a'))).toBe(false);
    expect(keptDesigns()).toEqual([]);
    expect(() => removeKept('a')).not.toThrow();
  });

  test('have ids of their own', () => {
    expect(new Set(Array.from({ length: 1000 }, newKeptId)).size).toBe(1000);
  });
});
