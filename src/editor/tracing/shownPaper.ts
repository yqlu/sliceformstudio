import { useStore } from 'zustand/react';
import { createStore } from 'zustand/vanilla';

/** All of the design, or what is on the screen. In 3D, both are seen from where the camera is. */
export type PictureShows = 'all' | 'view';

/** px */
export interface PictureSize {
  readonly width: number;
  readonly height: number;
}

/** A strip as it stands or floats in 3D right now, with the color that it has there */
export interface ShownSolid {
  readonly name: string;
  /** Its color is how much of the light it gives back, from 0 to 1. */
  readonly material: { readonly name: string; readonly color: readonly [number, number, number] };
  /** In px of the design. x goes to the right, y to the top, and z up from the table. */
  readonly solid: {
    readonly corners: readonly (readonly [number, number, number])[];
    readonly faces: readonly (readonly number[])[];
  };
}

/** For whoever waits for a picture */
export interface PictureWatch {
  /** Once this is aborted, it isn't drawn any further, and is null. */
  readonly signal: AbortSignal;
  /** From 0 to 1 */
  readonly onProgress: (share: number) => void;
}

/** The camera of the 3D view. */
export interface ShownPaper {
  readonly zoomBy: (factor: number) => void;
  /** All of the design again, seen from where it is at first. */
  readonly fit: () => void;
  /** px on the screen, as if someone dragged it that far. */
  readonly turnBy: (x: number, y: number) => void;
  /** In any unit. For the proportions of a picture. */
  readonly pictureSize: (shows: PictureShows) => PictureSize;
  /** A PNG that looks like the canvas. null if it is more than the browser can do. */
  readonly preview: (shows: PictureShows, size: PictureSize) => Promise<Blob | null>;
  /** The same with softer edges and shade, and with the paper reflected in the table. That can take seconds. */
  readonly picture: (shows: PictureShows, size: PictureSize, watch: PictureWatch) => Promise<Blob | null>;
  /** All strips, wherever the camera is */
  readonly solids: () => readonly ShownSolid[];
}

interface State {
  /** Once it was made, it stays there in all modes. */
  readonly isThere: boolean;
  /** Whether 3D shows the design, or has found out that there are no strips to show. Until then, people wait. */
  readonly isReady: boolean;
  readonly paper: ShownPaper | null;
}
const store = createStore<State>(() => ({ isThere: false, isReady: false, paper: null }));

/** For the buttons and keys, which are there from the start. null in all other modes, and until the code for 3D is there. */
export const shownPaper = (): ShownPaper | null => store.getState().paper;
export const setShownPaper = (paper: ShownPaper | null): void => store.setState({ paper });

export const usePaperThere = (): boolean => useStore(store, ({ isThere }) => isThere);
export const setPaperThere = (isThere: boolean): void => store.setState({ isThere });

export const usePaperReady = (): boolean => useStore(store, ({ isReady }) => isReady);
export const setPaperReady = (isReady: boolean): void => store.setState({ isReady });
