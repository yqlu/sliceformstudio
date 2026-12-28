import { useStore } from 'zustand/react';
import { createStore } from 'zustand/vanilla';

/** The camera of the 3D view. */
export interface ShownPaper {
  readonly zoomBy: (factor: number) => void;
  /** All of the design again, seen from where it is at first. */
  readonly fit: () => void;
  /** px on the screen, as if someone dragged it that far. */
  readonly turnBy: (x: number, y: number) => void;
}

interface State {
  /** Once it was made, it stays there in all modes. */
  readonly isThere: boolean;
  readonly paper: ShownPaper | null;
}
const store = createStore<State>(() => ({ isThere: false, paper: null }));

/** For the buttons and keys, which are there from the start. null in all other modes, and until the code for 3D is there. */
export const shownPaper = (): ShownPaper | null => store.getState().paper;
export const setShownPaper = (paper: ShownPaper | null): void => store.setState({ paper });

export const usePaperThere = (): boolean => useStore(store, ({ isThere }) => isThere);
export const setPaperThere = (isThere: boolean): void => store.setState({ isThere });
