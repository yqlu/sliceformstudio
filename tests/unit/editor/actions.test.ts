import { describe, expect, test } from 'vitest';
import { keysLabel, matches } from '../../../src/editor/actions/keys.ts';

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
