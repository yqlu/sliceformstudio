import type { Action } from './action.ts';

const isMac = (): boolean => /^(Mac|iP)/.test(navigator.platform);

type KeyPress = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>;

/** Whether a key press is what an action's `keys` describe. */
export function matches(keys: string, press: KeyPress, mac = isMac()): boolean {
  const { modifiers, key } = parse(keys);
  const [mod, other] = mac ? [press.metaKey, press.ctrlKey] : [press.ctrlKey, press.metaKey];
  const pressed = keyOf(press);
  // Which signs need Shift depends on the keyboard.
  const shiftCounts = !/^[^\p{L}]$/u.test(key);
  return (
    pressed === key &&
    mod === modifiers.has('mod') &&
    !other &&
    press.altKey === modifiers.has('alt') &&
    (!shiftCounts || press.shiftKey === modifiers.has('shift'))
  );
}

/** For tooltips: Ctrl+Z, or ⌘Z on a Mac. */
export function keysLabel({ keys: [first] }: Pick<Action, 'keys'>, mac = isMac()): string | undefined {
  if (first === undefined) return undefined;
  const { modifiers, key } = parse(first);
  const names = mac ? { mod: '⌘', shift: '⇧', alt: '⌥' } : { mod: 'Ctrl', shift: 'Shift', alt: 'Alt' };
  const parts = (['mod', 'shift', 'alt'] as const)
    .filter((name) => modifiers.has(name))
    .map((name) => names[name]);
  return [...parts, `${key.charAt(0).toUpperCase()}${key.slice(1)}`].join(mac ? '' : '+');
}

function parse(keys: string): { readonly modifiers: ReadonlySet<string>; readonly key: string } {
  // The key itself can be a plus sign.
  const [, before = '', key = ''] = /^((?:\w+\+)*)(.+)$/.exec(keys) ?? [];
  return { modifiers: new Set(before.split('+')), key };
}

/** On a Greek or Cyrillic keyboard, the letter that is in the same place on a Latin one. */
function keyOf({ key, code }: KeyPress): string {
  const isOtherScript = key.length === 1 && /[^\p{Script=Latin}\p{Script=Common}]/u.test(key);
  return (isOtherScript && code.startsWith('Key') ? code.slice(3) : key).toLowerCase();
}
