import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { defined, degrees } from '../../../src/core/brand.ts';
import type { Command } from '../../../src/core/commands/command.ts';
import { translation } from '../../../src/core/geometry/space.ts';
import { type Design, EMPTY_DESIGN } from '../../../src/core/model/design.ts';
import { keeper } from '../../../src/editor/files/keepWork.ts';
import { keptDesigns } from '../../../src/editor/files/keptDesigns.ts';
import type { Draft } from '../../../src/editor/store/editorState.ts';
import { editorStore } from '../../../src/editor/store/editorStore.ts';
import { FakeStorage, fakeBrowser } from '../../support/fakeBrowser.ts';
import { EXACT_TILES } from '../../support/randomCommands.ts';
import { openSaved } from '../../support/savedFile.ts';

const SQUARE = defined(EXACT_TILES[1], 'square');
const WITH_SQUARE: Design = { ...EMPTY_DESIGN, palette: [SQUARE] };
const now = editorStore.getState;
const place: Command = { kind: 'placeTile', def: SQUARE.id, at: translation(0, 0) };
const tilesIn = (text: string) => openSaved(text).groups.length;
/** Name and number of tiles of everything that is stored. */
const stored = () => keptDesigns().map(({ name, text }) => [name, tilesIn(text)]);

let stop = () => {};
function start(storage?: FakeStorage) {
  const browser = fakeBrowser(storage);
  now().open(WITH_SQUARE, 'star');
  now().say('');
  stop = keeper.start();
  const leave = () => {
    const event = new Event('beforeunload', { cancelable: true });
    browser.window.dispatchEvent(event);
    return { asks: event.defaultPrevented };
  };
  return { ...browser, leave };
}

beforeEach(() => vi.useFakeTimers({ now: 1_000_000 }));
afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a design is kept', () => {
  test('after its first change, and then under the same id', () => {
    start();
    vi.advanceTimersByTime(60_000);
    expect(stored()).toEqual([]);
    expect(now().keptAs).toBeNull();
    now().run(place);
    vi.advanceTimersByTime(2000);
    expect(stored()).toEqual([['star', 1]]);
    expect(now().keptAs).toBe(keptDesigns()[0]?.id);
    now().run(place);
    vi.advanceTimersByTime(2000);
    expect(stored()).toEqual([['star', 2]]);
  });

  test('at most every second and a half', () => {
    const { storage } = start();
    const write = vi.spyOn(storage, 'setItem');
    for (let i = 0; i < 30; i++) {
      now().run(place);
      vi.advanceTimersByTime(100);
    }
    expect(write).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(60_000);
    expect(write.mock.calls.length).toBeLessThanOrEqual(3);
    expect(stored()).toEqual([['star', 30]]);
  });

  test('not while something is being dragged', () => {
    const { window } = start();
    now().run(place);
    window.dispatchEvent(new Event('pointerdown'));
    vi.advanceTimersByTime(20_000);
    expect(stored()).toEqual([]);
    window.dispatchEvent(new Event('pointerup'));
    vi.advanceTimersByTime(2000);
    expect(stored()).toEqual([['star', 1]]);
  });

  test('at once when the page is hidden or left', () => {
    const { window, document } = start();
    now().run(place);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(stored()).toEqual([]);
    document.hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(stored()).toEqual([['star', 1]]);
    now().run(place);
    window.dispatchEvent(new Event('pagehide'));
    expect(stored()).toEqual([['star', 2]]);
  });

  test('with the last change before another one was opened', () => {
    start();
    now().run(place);
    now().open(WITH_SQUARE, 'moon');
    expect(stored()).toEqual([['star', 1]]);
    expect(now().keptAs).toBeNull();
    vi.advanceTimersByTime(60_000);
    expect(stored()).toEqual([['star', 1]]);
    now().run(place);
    vi.advanceTimersByTime(2000);
    expect(new Set(stored().map(([name]) => name))).toEqual(new Set(['star', 'moon']));
  });

  test('under its new name, but a new name alone is no reason to keep it', () => {
    start();
    now().rename('sun');
    vi.advanceTimersByTime(60_000);
    expect(stored()).toEqual([]);
    now().run(place);
    vi.advanceTimersByTime(2000);
    now().rename('moon');
    vi.advanceTimersByTime(2000);
    expect(stored()).toEqual([['moon', 1]]);
  });

  test('together with whether a file has it', () => {
    start();
    now().run(place);
    vi.advanceTimersByTime(2000);
    expect(keptDesigns()[0]?.isSaved).toBe(false);
    now().markSaved();
    vi.advanceTimersByTime(2000);
    expect(keptDesigns()[0]?.isSaved).toBe(true);
  });

  test('not if everything was undone, or if only the view moved', () => {
    start();
    now().run(place);
    now().undo();
    now().setView({ ...EMPTY_DESIGN.view, e: 100 });
    vi.advanceTimersByTime(60_000);
    expect(stored()).toEqual([]);
  });

  test('with what it had last if all of it is deleted', () => {
    start();
    now().run(place);
    vi.advanceTimersByTime(2000);
    now().run([{ kind: 'clearCanvas' }, { kind: 'deleteTileDef', def: SQUARE.id }]);
    vi.advanceTimersByTime(2000);
    expect(stored()).toEqual([['star', 1]]);
  });
});

describe('changes in a panel', () => {
  const motif = (angle: number): readonly Command[] => [
    {
      kind: 'setMotifs',
      motifs: [{ def: SQUARE.id, motif: { kind: 'star', angle: degrees(angle), depth: 1 } }],
    },
  ];
  const draft = (angle: number, unsaved: Draft['unsaved'] = motif(angle)): Draft => ({
    commands: motif(angle),
    unsaved,
    undo: null,
    redo: null,
    apply: () => true,
  });
  const angles = () =>
    keptDesigns().map(({ text }) => {
      const kept = openSaved(text).palette[0]?.motif;
      return kept?.kind === 'star' ? kept.angle : null;
    });

  test('are kept before anyone applies them, and gone again after Cancel', () => {
    start();
    now().setDraft(draft(40));
    expect(now().design).toBe(WITH_SQUARE);
    vi.advanceTimersByTime(2000);
    expect(angles()).toEqual([40]);
    expect(keptDesigns()[0]?.isSaved).toBe(false);
    now().setDraft(draft(41));
    vi.advanceTimersByTime(2000);
    expect(angles()).toEqual([41]);
    now().setDraft(null);
    vi.advanceTimersByTime(2000);
    expect(angles()).toEqual([null]);
    expect(keptDesigns()[0]?.isSaved).toBe(true);
  });

  test('are kept when the page is left or another design comes', () => {
    const { leave } = start();
    now().setDraft(draft(40));
    expect(leave()).toEqual({ asks: false });
    expect(angles()).toEqual([40]);
    now().setDraft(draft(41));
    now().open(EMPTY_DESIGN, 'other');
    expect(angles()).toEqual([41]);
  });

  test('are kept although someone else reacts first to the other design', () => {
    start();
    stop();
    const stopTalking = editorStore.subscribe(({ opened }, before) => {
      if (opened !== before.opened) now().say('Welcome');
    });
    const stopKeeping = keeper.start();
    now().setDraft(draft(41));
    now().open({ ...EMPTY_DESIGN, palette: [SQUARE] }, 'other');
    expect(keptDesigns().map(({ name }) => name)).toEqual(['star']);
    expect(angles()).toEqual([41]);
    vi.advanceTimersByTime(60_000);
    expect(keptDesigns()).toHaveLength(1);
    stopTalking();
    stopKeeping();
  });

  test('that are only there to look at are not', () => {
    start();
    now().setDraft(draft(40, null));
    vi.advanceTimersByTime(60_000);
    expect(stored()).toEqual([]);
    now().setDraft(draft(40, motif(50)));
    vi.advanceTimersByTime(2000);
    expect(angles()).toEqual([50]);
  });
});

describe('leaving the page', () => {
  test('asks nothing, because changes are kept at once', () => {
    const { leave } = start();
    expect(leave()).toEqual({ asks: false });
    now().run(place);
    expect(leave()).toEqual({ asks: false });
    expect(stored()).toEqual([['star', 1]]);
  });

  test('asks if they can’t be kept and aren’t in a file', () => {
    const { leave } = start(new FakeStorage(100));
    expect(leave()).toEqual({ asks: false });
    now().run(place);
    expect(leave()).toEqual({ asks: true });
    now().markSaved();
    expect(leave()).toEqual({ asks: false });
  });
});

describe('without room in the storage', () => {
  test('that is said once, and everything else works', () => {
    start(new FakeStorage(100));
    now().run(place);
    vi.advanceTimersByTime(2000);
    expect(now().notice).toMatchObject({ tone: 'error', text: expect.stringContaining('can’t keep') });
    expect(now().keptAs).toBeNull();
    const said = now().notice;
    now().run(place);
    vi.advanceTimersByTime(2000);
    expect(now().notice).toBe(said);
    expect(now().design.groups).toHaveLength(2);
  });
});
