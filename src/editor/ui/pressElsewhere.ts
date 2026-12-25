import { type RefObject, useEffect, useEffectEvent, useRef } from 'react';

/** px that a press may move and still be a click. */
const CLICK_DISTANCE = 4;

/**
 * Calls `onEnd` after each press outside of an element, or after any press if that is null, right before the click that comes of it. Whatever changes the page
 * earlier could move away what is pressed, and then there is no click. As soon as it is a drag, there won't be one anyway.
 * The result says whether there is such a press at the moment.
 */
export function usePressElsewhere(
  inside: RefObject<HTMLElement | null> | null,
  onEnd: (pressed: EventTarget | null) => void,
): RefObject<boolean> {
  const isPressed = useRef(false);
  const end = useEffectEvent(onEnd);
  useEffect(() => {
    const listening = new AbortController();
    let press: PointerEvent | null = null;
    const setPress = (next: PointerEvent | null) => {
      press = next;
      isPressed.current = next !== null;
    };
    const finish = () => {
      if (!press) return;
      const { target } = press;
      setPress(null);
      end(target);
    };
    const move = (event: PointerEvent) => {
      if (!press) return;
      // It was let go where the page couldn't hear it.
      if (event.buttons === 0) setPress(null);
      else if (Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) > CLICK_DISTANCE)
        finish();
    };
    const down = (event: PointerEvent) => {
      const isInside = event.target instanceof Node && inside?.current?.contains(event.target);
      setPress(isInside || isOnScrollBar(event) ? null : event);
    };
    const listen = (type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel', then: typeof down) =>
      // Before anyone who does something with the click.
      window.addEventListener(type, then, { signal: listening.signal, capture: true });
    listen('pointerdown', down);
    listen('pointermove', move);
    listen('pointerup', finish);
    listen('pointercancel', finish);
    return () => {
      listening.abort();
      setPress(null);
    };
  }, [inside]);
  return isPressed;
}

/** Whoever scrolls doesn't go anywhere. */
const isOnScrollBar = ({ target, offsetX }: PointerEvent): boolean =>
  target instanceof HTMLElement && target.scrollHeight > target.clientHeight && offsetX > target.clientWidth;
