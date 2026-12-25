import { type RefObject, useLayoutEffect, useRef, useState } from 'react';
import type { HexColor } from '../../core/brand.ts';
import type { PaintPlace } from '../../core/trace/paint.ts';
import { paint } from '../tracing/painting.ts';
import type { ColorOfStrips, ShownStrip, StripKey } from '../tracing/stripView.ts';
import { announce } from '../ui/announcements.tsx';
import { allPlaces, isSamePlace, placeIn, placeOf } from './places.ts';
import type { Pointed } from './pointing.ts';
import type { RowDrag, RowDragEnd } from './rowDrag.tsx';
import { LIFTED_HELP, movedMessage, notMovedMessage, placeName, stripName } from './texts.ts';

interface DraggingOptions {
  /** Its children are the elements of the cards. */
  readonly list: RefObject<HTMLElement | null>;
  readonly cards: readonly ColorOfStrips[];
  /** Those that show their strips. */
  readonly opened: ReadonlySet<HexColor | null>;
  readonly pointAt: (pointed: Pointed) => void;
}

/** What happens while a strip is dragged to another place or another color. Only letting go changes the design. */
export function useDragging({ list, cards, opened, pointAt }: DraggingOptions) {
  const [drag, setDrag] = useState<RowDrag | null>(null);
  /** The same, but ahead of the screen: keys can come faster than that. */
  const latest = useRef<RowDrag | null>(null);
  const change = (next: RowDrag | null): void => {
    latest.current = next;
    setDrag(next);
  };
  /** The strip that gets the keyboard next, wherever its row is by then. */
  const focusOn = useRef<StripKey | null>(null);
  useLayoutEffect(() => {
    if (drag || focusOn.current === null) return;
    focusOnStrip(focusOn.current, list.current, cards);
    focusOn.current = null;
  });

  const find = (strip: StripKey): ShownStrip | undefined =>
    cards.flatMap(({ strips }) => strips).find(({ key }) => key === strip);
  const describe = (strip: StripKey, place: PaintPlace): string => {
    const others = cards
      .find(({ color }) => color === place.color)
      ?.strips.filter(({ key }) => key !== strip);
    return placeName(place, (others?.length ?? 0) + 1);
  };

  return {
    drag,
    onStart: (start: Omit<RowDrag, 'to'>): void => {
      const shown = find(start.strip);
      if (!shown) return;
      change({ ...start, to: placeOf(cards, start.strip) });
      if (start.by === 'keyboard') announce(`${stripName(shown.number)}. ${LIFTED_HELP}`);
    },
    onPoint: (y: number | null): void => {
      const now = latest.current;
      if (!now || !list.current) return;
      const to = y === null ? null : placeAt(list.current, cards, now, y);
      const isSame = now.to && to ? isSamePlace(now.to, to) : now.to === to;
      if (!isSame) change({ ...now, to });
    },
    onStep: (by: -1 | 1): void => {
      const now = latest.current;
      if (!now) return;
      const places = allPlaces(cards, opened, now.strip);
      const next = places[places.findIndex((place) => now.to && isSamePlace(place, now.to)) + by];
      if (!next) return;
      change({ ...now, to: next });
      announce(describe(now.strip, next));
    },
    onEnd: (how: RowDragEnd): void => {
      const now = latest.current;
      change(null);
      const shown = now && find(now.strip);
      if (!shown) return;
      const { strip, to, by } = now;
      const isDropped = how === 'dropped' && to !== null;
      if (isDropped) paint(shown, to);
      // So that the canvas looks the same until the mouse goes somewhere else.
      if (isDropped && by === 'mouse') pointAt({ kind: 'strip', strip, color: to.color });
      if (by !== 'keyboard') return;
      if (how !== 'left') focusOn.current = strip;
      const name = stripName(shown.number);
      announce(isDropped ? movedMessage(name, describe(strip, to)) : notMovedMessage(name));
    },
  };
}

/** Where a strip goes if it is let go at this height of the window. null if no color is there. */
function placeAt(
  list: HTMLElement,
  cards: readonly ColorOfStrips[],
  { strip, rowHeight }: RowDrag,
  y: number,
): PaintPlace | null {
  const at = [...list.children].findIndex((element) => {
    const { top, bottom } = element.getBoundingClientRect();
    return top <= y && y < bottom;
  });
  const card = cards[at];
  if (!card) return null;
  const rows = list.children[at]?.querySelector('ol')?.getBoundingClientRect();
  return placeIn(card, strip, rows ? Math.floor((y - rows.top) / rowHeight) : null);
}

/** Its row, or its color if that is closed. */
function focusOnStrip(strip: StripKey, list: HTMLElement | null, cards: readonly ColorOfStrips[]): void {
  const card = cards.findIndex(({ strips }) => strips.some(({ key }) => key === strip));
  const element = list?.querySelector(`[data-row="${strip}"]`) ?? list?.children[card];
  element?.querySelector('button')?.focus();
}
