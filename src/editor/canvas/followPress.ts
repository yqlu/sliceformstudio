import { isSamePlace } from './precision.ts';

/** What follows the pointer until it is let go. */
export interface Follower {
  readonly move: (event: PointerEvent) => void;
  readonly drop: (event: PointerEvent) => void;
  readonly cancel: () => void;
}

interface FollowOptions {
  /** px that the pointer may move and still be where it was. Normally as many as on the canvas. */
  readonly stillness?: number;
}

/**
 * For a press outside of the canvas that can become a drag. `start` is called once, as soon as the pointer has moved a few
 * pixels. Escape cancels, and so does the browser when a finger scrolls.
 */
export function followPress(
  press: PointerEvent,
  start: () => Follower,
  { stillness }: FollowOptions = {},
): void {
  const listening = new AbortController();
  const { signal } = listening;
  let follower: Follower | null = null;
  const listen = (type: 'pointermove' | 'pointerup' | 'pointercancel', then: (event: PointerEvent) => void) =>
    window.addEventListener(type, (event) => event.pointerId === press.pointerId && then(event), { signal });
  const cancel = () => {
    listening.abort();
    follower?.cancel();
  };
  listen('pointermove', (event) => {
    if (!follower && isSamePlace(press, event, stillness)) return;
    follower ??= start();
    follower.move(event);
  });
  listen('pointerup', (event) => {
    listening.abort();
    follower?.drop(event);
  });
  listen('pointercancel', cancel);
  const onKeyDown = (event: KeyboardEvent) => {
    if (!follower) return;
    // Nothing else may happen in the meantime.
    event.stopPropagation();
    event.preventDefault();
    if (event.key === 'Escape') cancel();
  };
  window.addEventListener('keydown', onKeyDown, { signal, capture: true });
}
