import { editorStore } from '../store/editorStore.ts';

type Load = () => Promise<unknown>;

/** ms before the first part and between two, so that they never keep anything else waiting. */
const PAUSE = 300;

const parts: Load[] = [];

/** Adds a part to what `loadAhead` loads. */
export const addPart = (load: Load): void => {
  parts.push(load);
};

const isQuiet = (): boolean => document.readyState === 'complete' && editorStore.getState().opening === null;

/**
 * Loads what the editor doesn't need at first, one part after the other, while nobody waits for anything. So all of it is
 * there at the first click, also if the connection is gone by then or the site has a new version. Starts with `first`, and
 * returns a function that stops it.
 */
export function loadAhead(first: readonly Load[]): () => void {
  const waiting = [...first, ...parts];
  let timer = setTimeout(next, PAUSE);
  async function next(): Promise<void> {
    if (isQuiet()) {
      const load = waiting.shift();
      // Whoever needs it tries again and says so if it's missing.
      await load?.().catch(() => {});
    }
    if (waiting.length > 0) timer = setTimeout(next, PAUSE);
  }
  return () => {
    waiting.length = 0;
    clearTimeout(timer);
  };
}
