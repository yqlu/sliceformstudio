import type { HexColor } from '../../core/brand.ts';
import type { Point } from '../../core/geometry/space.ts';
import type { ShownStrip, StripView } from './stripView.ts';

/** What the canvas shows in strip view. */
export interface ShownStrips {
  /** Of the design as it is right now, which can be ahead of the screen. */
  readonly view: () => StripView;
  /** The strip at a place, or near it. `reach` is in px on the canvas. */
  readonly at: (at: Point<'canvas'>, reach: number) => ShownStrip | null;
  /** null takes the color off. */
  readonly paint: (strip: ShownStrip, color: HexColor | null) => void;
}

let shown: ShownStrips | null = null;

/**
 * For the canvas and its tools, which are there from the start, while the code for strips is loaded later. null for tiles,
 * and until that code is there.
 */
export const shownStrips = (): ShownStrips | null => shown;
export const setShownStrips = (next: ShownStrips | null): void => {
  shown = next;
};
