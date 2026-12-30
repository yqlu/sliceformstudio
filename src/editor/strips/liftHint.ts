import { useEffect, useState } from 'react';
import { useStore } from 'zustand/react';
import { createStore } from 'zustand/vanilla';
import { useEditor } from '../store/editorStore.ts';

/** In the storage of this browser. It is only there once nobody needs the hint any more. */
const KEY = 'sliceform-studio/knows-lifting';

const store = createStore<{ readonly isNeeded: boolean }>(() => ({ isNeeded: !isStored() }));

/** For good, also after another visit. */
export function endLiftHint(): void {
  store.setState({ isNeeded: false });
  try {
    localStorage.setItem(KEY, 'true');
  } catch {
    // The browser doesn't let this page store anything. Then it is over until the page is left.
  }
}

/** Whether to say that a color or a strip in the list can be lifted. Not after someone has done it or closed the hint. */
export function useLiftHint(): boolean {
  const isLifted = useEditor(({ paperPick }) => paperPick !== null);
  useEffect(() => {
    if (isLifted) endLiftHint();
  }, [isLifted]);
  return useStore(store, ({ isNeeded }) => isNeeded);
}

/** The same above the list. There it stays until 3D is opened again, or the list would move under the finger that lifts something. */
export function useLiftHintInList(): boolean {
  const isNeeded = useLiftHint();
  const [wasNeeded] = useState(isNeeded);
  return wasNeeded;
}

function isStored(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}
