import { useStore } from 'zustand/react';
import { createStore } from 'zustand/vanilla';
import type { GroupId } from '../../core/brand.ts';
import { type Affine, apply, compose, type Point, rotation, translation } from '../../core/geometry/space.ts';
import type { Design } from '../../core/model/design.ts';
import { indexDesign } from '../../core/model/designIndex.ts';
import type { EditorStore } from '../store/createEditorStore.ts';
import { shownDesign } from '../store/editorState.ts';
import { liftGroup } from './liftGroup.ts';

/** ms, as in the legacy app. */
const DURATION = 250;

/** Where a group is on the way, from 0 to 1. */
export type GroupPath = (progress: number) => Affine<'group', 'canvas'>;

/** Groups on their way to where the design already has them. */
export interface Motion {
  /**
   * What the canvas draws until they have arrived. When tiles come together, that is the design from before, so marks have to
   * wait. When something breaks or turns, it is the new one, and what is selected moves along.
   */
  readonly drawn: Design;
  readonly paths: ReadonlyMap<GroupId, GroupPath>;
}

const store = createStore<{ readonly motion: Motion | null }>(() => ({ motion: null }));
export const useMotion = (): Motion | null => useStore(store, ({ motion }) => motion);

let stopWatching = () => {};

/** Everything but the drawing goes by the design at once. If that changes again, the drawing catches up without a motion. */
export function startMotion(editor: EditorStore, motion: Motion): void {
  endMotion();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const goal = shownDesign(editor.getState());
  stopWatching = editor.subscribe((state) => {
    if (shownDesign(state) !== goal) endMotion();
  });
  store.setState({ motion });
}

/** Shows how a group got to where it is by turning around a point. */
export function startTurn(editor: EditorStore, id: GroupId, angle: number, pivot: Point<'canvas'>): void {
  const drawn = shownDesign(editor.getState());
  const { toCanvas } = indexDesign(drawn).group(id);
  const back = compose(
    translation<'canvas'>(pivot.x, pivot.y),
    compose(rotation<'canvas', 'canvas'>(-angle), translation<'canvas'>(-pivot.x, -pivot.y)),
  );
  startMotion(editor, { drawn, paths: new Map([[id, pathTo(toCanvas, back, pivot)]]) });
}

export function endMotion(): void {
  stopWatching();
  stopWatching = () => {};
  if (store.getState().motion) store.setState({ motion: null });
}

/** Moves what is drawn. Returns a function that stops it. */
export function play({ paths }: Motion): () => void {
  const groups = [...paths].map(([group, path]) => ({ lifted: liftGroup(group), path }));
  const show = (progress: number) => {
    for (const { lifted, path } of groups) lifted.moveTo(path(progress));
  };
  let start: number | null = null;
  const step = (now: number) => {
    start ??= now;
    const time = (now - start) / DURATION;
    if (time >= 1) {
      endMotion();
      return;
    }
    show(eased(time));
    frame = requestAnimationFrame(step);
  };
  show(0);
  let frame = requestAnimationFrame(step);
  return () => {
    cancelAnimationFrame(frame);
    for (const { lifted } of groups) lifted.putBack();
  };
}

/** Slow at both ends. */
const eased = (time: number): number => (time < 0.5 ? 4 * time ** 3 : 1 - (2 - 2 * time) ** 3 / 2);

/**
 * The way to a place on the canvas from another one, as a solid piece: `anchor`, a point at the goal, comes there in a
 * straight line, while everything turns around it the shorter way.
 */
export function pathTo(
  goal: Affine<'group', 'canvas'>,
  detour: Affine<'canvas', 'canvas'>,
  anchor: Point<'canvas'>,
): GroupPath {
  const from = apply(detour, anchor);
  const angle = Math.atan2(detour.b, detour.a);
  return (progress) => {
    const left = 1 - progress;
    const at = { x: anchor.x + (from.x - anchor.x) * left, y: anchor.y + (from.y - anchor.y) * left };
    return compose(
      translation<'canvas'>(at.x, at.y),
      compose(
        rotation<'canvas', 'canvas'>(angle * left),
        compose(translation<'canvas'>(-anchor.x, -anchor.y), goal),
      ),
    );
  };
}
