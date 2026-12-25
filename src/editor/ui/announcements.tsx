import { useStore } from 'zustand/react';
import { createStore } from 'zustand/vanilla';

/** ms. While a key repeats, only what it leads to in the end is said. */
const PAUSE = 300;

const store = createStore<{ readonly text: string }>(() => ({ text: '' }));
let timer: ReturnType<typeof setTimeout> | undefined;

/** Tells screen readers what the keys do on the canvas. Everybody else sees that. */
export function announce(text: string): void {
  clearTimeout(timer);
  // Without a gap, the same words wouldn't be read out twice.
  store.setState({ text: '' });
  timer = setTimeout(() => store.setState({ text }), PAUSE);
}

/** Has to be there from the start, because only changes are read out. */
export const Announcements = () => (
  <p aria-live="polite" className="sr-only">
    {useStore(store, ({ text }) => text)}
  </p>
);
