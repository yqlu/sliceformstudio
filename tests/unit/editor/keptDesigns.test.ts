import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  bringBack,
  type KeptDesign,
  keepDesign,
  keptDesign,
  keptDesigns,
  newKeptId,
  removeKept,
  removeOldest,
  timeOfChange,
} from '../../../src/editor/files/keptDesigns.ts';
import { blockStorage, FakeStorage, fakeBrowser } from '../../support/fakeBrowser.ts';

const kept = (id: string, about: Partial<KeptDesign> = {}): KeptDesign => ({
  id,
  name: 'star',
  changedAt: 1000,
  isSaved: false,
  template: null,
  text: '{"version": 1,\n"palette": []}\n',
  ...about,
});
const ids = () => keptDesigns().map(({ id }) => id);
const keepMany = (count: number) => {
  for (let i = 0; i < count; i++) keepDesign(kept(`${i}`, { changedAt: i }));
};

afterEach(() => vi.unstubAllGlobals());

describe('designs in the storage of the browser', () => {
  test('come back as they were, the last one first', () => {
    fakeBrowser();
    const [first, second] = [
      kept('a', { isSaved: true, template: 'girih' }),
      kept('b', { name: 'Ö "x"\ny', changedAt: 2000 }),
    ];
    keepDesign(first);
    keepDesign(second);
    expect(keptDesigns()).toEqual([second, first]);
    keepDesign({ ...first, changedAt: 3000 });
    expect(ids()).toEqual(['a', 'b']);
    removeKept('a');
    expect(keptDesigns()).toEqual([second]);
    expect(keptDesign('a')).toBeNull();
    expect(keptDesign('b')).toEqual(second);
  });

  test('are twelve at most, and the oldest go first', async () => {
    fakeBrowser();
    keepMany(15);
    await removeOldest('14');
    expect(ids().map(Number)).toEqual([14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
  });

  test('stay while a tab works on them, however many tabs there are', async () => {
    const { locks } = fakeBrowser();
    const openElsewhere = (id: string) => locks.held.push(`sliceform-studio/design/${id}`);
    for (const id of ['0', '2']) openElsewhere(id);
    keepMany(15);
    await removeOldest('14');
    expect(ids().map(Number)).toEqual([14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 0]);
    keepMany(20);
    for (const id of ids()) openElsewhere(id);
    await removeOldest('19');
    expect(ids()).toHaveLength(20);
  });

  test('go the same way in a browser that can’t tell what is open', async () => {
    fakeBrowser();
    vi.stubGlobal('navigator', {});
    keepMany(15);
    await removeOldest('0');
    expect(ids().map(Number)).toEqual([14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 0]);
  });

  test('stay in order if the clock was set back', () => {
    fakeBrowser();
    vi.useFakeTimers({ now: 5000 });
    expect(timeOfChange()).toBe(5000);
    keepDesign(kept('a', { changedAt: timeOfChange() }));
    vi.setSystemTime(1000);
    keepDesign(kept('b', { changedAt: timeOfChange() }));
    keepDesign(kept('c', { changedAt: timeOfChange() }));
    expect(ids()).toEqual(['c', 'b', 'a']);
    vi.useRealTimers();
  });

  test('come back after they were removed, but not in place of a newer version', () => {
    fakeBrowser(new FakeStorage(300));
    keepDesign(kept('a'));
    removeKept('a');
    expect(bringBack(kept('a'))).toBe(true);
    expect(keptDesigns()).toEqual([kept('a')]);
    const newer = kept('a', { changedAt: 2000 });
    keepDesign(newer);
    expect(bringBack(kept('a'))).toBe(true);
    expect(keptDesigns()).toEqual([newer]);
    expect(bringBack(kept('b', { text: 'x'.repeat(300) }))).toBe(false);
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
