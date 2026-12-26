import { useStore } from 'zustand/react';
import { createStore } from 'zustand/vanilla';
import { DEFAULT_SETTINGS, type StripSettings } from '../../core/model/design.ts';
import { snapSettings } from '../../core/model/settings.ts';

/** From the docs. */
export const EXAMPLE = `[[[10, 20, 30, 40], [10, 20, 30, 40]],
 [[15, 25, 35, 45], [45, 35, 25, 15]]]`;

/** In the storage of this browser. It never leaves that. */
const KEY = 'sliceform-studio/typed-strips';

interface TypedStrips {
  /** What is in the field. */
  readonly text: string;
  /** Of the template. A length of 1 is 1 mm on a scale of 1. */
  readonly settings: StripSettings;
}

const store = createStore<TypedStrips>(() => ({
  text: remembered() ?? EXAMPLE,
  settings: { ...DEFAULT_SETTINGS, widthFactor: 1 },
}));

export const useTyped = <T>(select: (state: TypedStrips) => T): T => useStore(store, select);
export const settingsNow = (): StripSettings => store.getState().settings;

export const changeSettings = (changes: Partial<StripSettings>): void =>
  store.setState(({ settings }) => ({ settings: snapSettings({ ...settings, ...changes }) }));

export function changeText(text: string): void {
  store.setState({ text });
  try {
    localStorage.setItem(KEY, text);
  } catch {
    // There is no room, or the browser doesn't let this page store anything. Everything else works without it.
  }
}

function remembered(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
