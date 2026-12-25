import { type FocusEvent, type PointerEvent, useLayoutEffect, useRef, useState } from 'react';
import { type HexColor, hexColor } from '../../core/brand.ts';
import { endHighlight, type Highlight, highlight } from '../canvas/highlights.ts';
import type { ColorOfStrips, StripKey } from '../tracing/stripView.ts';

/** What the mouse or the keyboard is on in the list. Elements name it with `data-color` and `data-row`. */
export type Pointed =
  | { readonly kind: 'color'; readonly color: HexColor | null }
  /** A row, which is gone once the strip has another color. */
  | { readonly kind: 'strip'; readonly strip: StripKey; readonly color: HexColor | null };

/** The strips that it is about. None if it isn't in the list any more. */
export function stripsPointedAt(
  cards: readonly ColorOfStrips[],
  pointed: Pointed | null,
): readonly StripKey[] {
  const card = pointed && cards.find(({ color }) => color === pointed.color);
  const strips = card?.strips.map(({ key }) => key) ?? [];
  return pointed?.kind === 'strip' ? strips.filter((key) => key === pointed.strip) : strips;
}

/** What is pointed at, a way to say so, and handlers for the list that find it out. Fingers point at nothing. */
export function usePointing() {
  const [underMouse, setUnderMouse] = useState<Pointed | null>(null);
  const [focused, setFocused] = useState<Pointed | null>(null);
  /** Someone goes through the list with the keyboard. */
  const isGoing = useRef(false);
  return {
    pointed: underMouse ?? focused,
    pointAt: setUnderMouse,
    handlers: {
      // Not on entering: rows can move under a mouse that nobody moves.
      onPointerMove: ({ target, pointerType }: PointerEvent) => {
        if (pointerType === 'touch') return;
        const next = pointedIn(target);
        setUnderMouse((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next));
      },
      onPointerLeave: () => setUnderMouse(null),
      onFocus: ({ target, relatedTarget }: FocusEvent) => {
        // The keyboard can also be brought back, from a picker or a dialog that is gone. That points at nothing, so that
        // someone sees what they have done there.
        isGoing.current = target.matches(':focus-visible') && (relatedTarget !== null || isGoing.current);
        setFocused(isGoing.current ? pointedIn(target) : null);
        // What was used last counts, also if the mouse still lies on something else.
        if (isGoing.current) setUnderMouse(null);
      },
      onBlur: ({ currentTarget, relatedTarget }: FocusEvent) => {
        if (relatedTarget && !currentTarget.contains(relatedTarget)) isGoing.current = false;
        setFocused(null);
      },
    },
  };
}

function pointedIn(target: EventTarget): Pointed | null {
  if (!(target instanceof Element)) return null;
  const card = target.closest<HTMLElement>('[data-color]')?.dataset.color;
  const strip = target.closest<HTMLElement>('[data-row]')?.dataset.row;
  if (card === undefined) return null;
  // Nothing stands for no color.
  const color = hexColor(card);
  return strip === undefined ? { kind: 'color', color } : { kind: 'strip', strip, color };
}

/** Strips that something beside the canvas is about. */
export type PointedOut = Extract<Highlight, { readonly kind: 'strips' }>;

/** Shows them on the canvas for as long as they aren't null, or until the pointer is on a strip there. */
export function usePointOut(next: PointedOut | null): void {
  useLayoutEffect(() => {
    if (next) highlight(next);
    else endHighlight('strips');
  }, [next]);
  useLayoutEffect(() => () => endHighlight('strips'), []);
}
