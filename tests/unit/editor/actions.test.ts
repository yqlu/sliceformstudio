import { afterEach, describe, expect, test, vi } from 'vitest';
import { existsIn } from '../../../src/editor/actions/action.ts';
import { ACTIONS } from '../../../src/editor/actions/all.ts';
import { keysLabel, matches } from '../../../src/editor/actions/keys.ts';
import { PANNING, zoomIn, zoomOut, zoomToFit } from '../../../src/editor/actions/view.ts';
import type { ModeKind } from '../../../src/editor/store/mode.ts';
import { setShownPaper } from '../../../src/editor/tracing/shownPaper.ts';

const NONE = { ctrlKey: false, metaKey: false, shiftKey: false, altKey: false };
const press = (key: string, held: Partial<typeof NONE> = {}, code = '') => ({ key, code, ...NONE, ...held });

describe('a shortcut', () => {
  test('needs exactly its modifiers', () => {
    expect(matches('mod+z', press('z', { ctrlKey: true }), false)).toBe(true);
    expect(matches('mod+z', press('z'), false)).toBe(false);
    expect(matches('mod+z', press('z', { ctrlKey: true, altKey: true }), false)).toBe(false);
    expect(matches('mod+z', press('Z', { ctrlKey: true, shiftKey: true }), false)).toBe(false);
    expect(matches('mod+shift+z', press('Z', { ctrlKey: true, shiftKey: true }), false)).toBe(true);
    expect(matches('d', press('d'), false)).toBe(true);
    expect(matches('d', press('d', { ctrlKey: true }), false)).toBe(false);
    expect(matches('d', press('d', { metaKey: true }), false)).toBe(false);
  });

  test('uses Command on a Mac, where Ctrl is something else', () => {
    expect(matches('mod+z', press('z', { metaKey: true }), true)).toBe(true);
    expect(matches('mod+z', press('z', { ctrlKey: true }), true)).toBe(false);
  });

  test('works with caps lock', () => {
    expect(matches('mod+z', press('Z', { ctrlKey: true }), false)).toBe(true);
    expect(matches('d', press('D'), false)).toBe(true);
  });

  test('with a sign doesn’t care whether that sign needs Shift', () => {
    expect(matches('+', press('+', { shiftKey: true }), false)).toBe(true);
    expect(matches('+', press('+'), false)).toBe(true);
    expect(matches('mod++', press('+', { ctrlKey: true }), false)).toBe(true);
    expect(matches('0', press('0'), false)).toBe(true);
  });

  test('goes by the place of the key in other scripts, and by the letter in Latin ones', () => {
    expect(matches('mod+z', press('я', { ctrlKey: true }, 'KeyZ'), false)).toBe(true);
    // On a German keyboard, Z is where Y is on others.
    expect(matches('mod+z', press('z', { ctrlKey: true }, 'KeyY'), false)).toBe(true);
    expect(matches('mod+z', press('y', { ctrlKey: true }, 'KeyZ'), false)).toBe(false);
  });

  test('is written as people know it', () => {
    expect(keysLabel({ keys: ['mod+shift+z', 'mod+y'] }, false)).toBe('Ctrl+Shift+Z');
    expect(keysLabel({ keys: ['mod+shift+z'] }, true)).toBe('⌘⇧Z');
    expect(keysLabel({ keys: ['backspace'] }, false)).toBe('Backspace');
    expect(keysLabel({ keys: ['+'] }, false)).toBe('+');
    expect(keysLabel({ keys: ['mod++'] }, false)).toBe('Ctrl++');
    expect(keysLabel({ keys: [] }, false)).toBeUndefined();
  });
});

describe('in each mode', () => {
  const EVERYWHERE = [
    'Undo',
    'Redo',
    'New',
    'Open',
    'Save',
    'Save as',
    'Zoom in',
    'Zoom out',
    'Zoom to fit',
    'Zoom to 100%',
    'Look further left',
    'Look further right',
    'Look further up',
    'Look further down',
  ];
  const ON_STRIPS = [
    'Go to the next strip',
    'Go to the previous strip',
    'Paint the strip',
    'Take the color off the strip',
    'Let go of the strip',
  ];
  const IN_CROP = [
    'Go to the next place',
    'Go to the previous place',
    'Go to the next place left',
    'Go to the next place right',
    'Go to the next place up',
    'Go to the next place down',
    'Crop as far as here',
    'Take this corner away',
    'Let go of the place',
  ];
  const IN_3D = ['Put lifted strips back'];
  const IN_TOOLS = ['Done'];
  const ON_LINES = [
    'Go to the next line',
    'Go to the previous line',
    'Go to the line on the left',
    'Go to the line on the right',
    'Go to the line above',
    'Go to the line below',
    'Go to the next point or end',
    'Go to the previous point or end',
    'Pick the line, or change what the point may do',
    'Let go of the last line',
    'Let go of all lines',
  ];
  const labelsIn = (mode: ModeKind) =>
    ACTIONS.filter((action) => existsIn(mode, action)).map(({ label }) => label);

  test('all actions but those for strips and tools exist while tiles are placed', () => {
    const elsewhere = [...ON_STRIPS, ...IN_3D, ...IN_CROP, ...ON_LINES, ...IN_TOOLS];
    const others = ACTIONS.map(({ label }) => label).filter((label) => !elsewhere.includes(label));
    expect(labelsIn('tiles')).toEqual(others);
  });

  test('nothing that changes tiles exists while strips are shown', () => {
    expect(labelsIn('strips').sort()).toEqual([...EVERYWHERE, ...ON_STRIPS].sort());
  });

  test('nothing that changes anything on the canvas exists in 3D, and nothing about a zoom in percent', () => {
    const everywhere = EVERYWHERE.filter((label) => label !== 'Zoom to 100%');
    expect(labelsIn('paper').sort()).toEqual([...everywhere, ...IN_3D].sort());
  });

  test.each([
    ['adjust', ON_LINES],
    ['crop', IN_CROP],
  ] as const)('nothing that moves tiles exists in the tool "%s"', (tool, own) => {
    expect(labelsIn(tool).sort()).toEqual([...EVERYWHERE, ...IN_TOOLS, ...own].sort());
  });
});

describe('while 3D is shown', () => {
  afterEach(() => setShownPaper(null));

  test('the keys of the view are for its camera', () => {
    const paper = {
      ...{ zoomBy: vi.fn(), fit: vi.fn(), turnBy: vi.fn() },
      ...{ pictureSize: vi.fn(), preview: vi.fn(), picture: vi.fn(), solids: vi.fn() },
    };
    setShownPaper(paper);
    for (const action of [zoomIn, zoomOut, zoomToFit]) action.run();
    expect(paper.zoomBy.mock.calls.map(([factor]) => factor > 1)).toEqual([true, false]);
    expect(paper.fit).toHaveBeenCalledOnce();
    // To look at it from further right, it has to turn to the left.
    PANNING.find(({ label }) => label === 'Look further right')?.run();
    expect(paper.turnBy.mock.lastCall?.[0]).toBeLessThan(0);
  });
});
