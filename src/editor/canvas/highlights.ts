import { useStore } from 'zustand/react';
import { createStore } from 'zustand/vanilla';
import type { GroupId, HexColor, TileId } from '../../core/brand.ts';
import type { Cut } from '../../core/commands/seam.ts';
import type { EdgeRef } from '../../core/model/design.ts';
import type { SegmentRef } from '../../core/optimize/constraint.ts';
import type { StripKey } from '../tracing/stripView.ts';
import type { CropAim } from './crop/aim.ts';
import type { PickedEdge } from './joinable.ts';
import type { CanvasTarget } from './targets.ts';

/** Something on the canvas to draw attention to while the pointer is there. */
export type Highlight =
  /** It reacts to a click or a drag. A tile stands for its whole group. */
  | CanvasTarget
  /** A click takes two tiles apart here, because there is only one way to do that. */
  | { readonly kind: 'join'; readonly edge: EdgeRef }
  /** A click joins the waiting edge to this one. */
  | { readonly kind: 'joinTo'; readonly edge: EdgeRef }
  /** A click selects this gap, by one of the edges around it. */
  | { readonly kind: 'gap'; readonly edge: EdgeRef }
  /** A click selects this tile along with the others, or lets go of it. In another group than theirs, it does nothing. */
  | { readonly kind: 'moreTiles'; readonly tile: TileId }
  /** A button takes these tiles off their group. */
  | { readonly kind: 'detach'; readonly group: GroupId; readonly tiles: readonly TileId[] }
  /** What is picked for a seam after a click. null if that lets go of the last one. */
  | { readonly kind: 'seam'; readonly group: GroupId; readonly cut: Cut | null }
  /** While someone drags by an edge: that edge, what it can be joined to, and what it would be joined to right now. */
  | { readonly kind: 'joinable'; readonly picked: PickedEdge; readonly to: EdgeRef | null }
  /**
   * The pointer or the keyboard is on this strip. A click gives it that color, and it shows it already. null takes its color
   * off.
   */
  | { readonly kind: 'paint'; readonly strip: StripKey; readonly color: HexColor | null }
  /** Something beside the canvas is about these. All others lose their color for now. */
  | {
      readonly kind: 'strips';
      readonly strips: readonly StripKey[];
      /** A color that someone tries out for them. */
      readonly as?: HexColor | null;
    }
  /** A click picks this line, or lets go of it. */
  | { readonly kind: 'line'; readonly line: SegmentRef }
  /** A point or an end on the lines that someone works on, by its place among those. */
  | { readonly kind: 'spot'; readonly spot: number }
  /** The pointer or the keyboard is on this relation in the list. */
  | { readonly kind: 'relation'; readonly id: number }
  /** What a click, a drag or a button makes of the crop of a group. */
  | { readonly kind: 'crop'; readonly group: GroupId; readonly aim: CropAim };

const store = createStore<{ readonly current: Highlight | null }>(() => ({ current: null }));

/** Takes the place of the highlight before. The selection has its own. */
export function highlight(next: Highlight | null): void {
  // The pointer moves much more often than it gets to something else.
  const isSame = JSON.stringify(next) === JSON.stringify(store.getState().current);
  if (!isSame) store.setState({ current: next });
}

/** Leaves one of another kind alone, which has taken its place. */
export function endHighlight(kind: Highlight['kind']): void {
  if (store.getState().current?.kind === kind) highlight(null);
}

/** Select what matters, so that nothing else is drawn again. What isn't in the design any more has to be left out. */
export const useHighlight = <T>(select: (now: Highlight | null) => T): T =>
  useStore(store, ({ current }) => select(current));
