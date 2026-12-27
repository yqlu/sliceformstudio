import {
  AutoScroller,
  Cursor,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
  Feedback,
  KeyboardSensor,
  PointerSensor,
  PreventSelection,
} from '@dnd-kit/dom';
import { DragDropProvider, DragOverlay, useDragDropManager, useDraggable } from '@dnd-kit/react';
import { type ReactNode, useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react';
import type { PaintPlace } from '../../core/trace/paint.ts';
import type { StripKey } from '../tracing/stripView.ts';
import { usePressElsewhere } from '../ui/pressElsewhere.ts';

// The only place that knows the library for dragging.

/** The mouse has to move a little first, and a finger has to stay for a moment, because it could mean to scroll. */
const SENSORS = [
  PointerSensor,
  KeyboardSensor.configure({
    keyboardCodes: {
      start: ['Space'],
      end: ['Space', 'Enter', 'Tab'],
      cancel: ['Escape'],
      up: ['ArrowUp'],
      down: ['ArrowDown'],
      left: [],
      right: [],
    },
  }),
];
/** Without its own words for screen readers. */
const PLUGINS = [AutoScroller, Cursor, Feedback.configure({ dropAnimation: null }), PreventSelection];

export interface RowDrag {
  readonly strip: StripKey;
  /** Where it goes if it is let go now. null puts it back. */
  readonly to: PaintPlace | null;
  /** px. All rows are as high as this one. */
  readonly rowHeight: number;
  readonly by: 'keyboard' | 'mouse' | 'finger';
}

/** Someone has let the row go, or put it back with Escape, or has gone on with something else, which puts it back too. */
export type RowDragEnd = 'dropped' | 'canceled' | 'left';

interface RowDragsProps {
  readonly drag: RowDrag | null;
  readonly onStart: (drag: Omit<RowDrag, 'to'>) => void;
  /** The pointer is at this height of the window. null if it is beside the list. */
  readonly onPoint: (y: number | null) => void;
  /** An arrow key was pressed: -1 for up and 1 for down. */
  readonly onStep: (by: -1 | 1) => void;
  readonly onEnd: (how: RowDragEnd) => void;
  /** The row that follows the pointer. */
  readonly lifted: ReactNode;
  readonly children: ReactNode;
}

/** The rows in here can be dragged. What that does is up to whoever uses it. */
export function RowDrags({ drag, onStart, onPoint, onStep, onEnd, lifted, children }: RowDragsProps) {
  const pointerAt = useRef<number | null>(null);
  /** Where the pointer was in the window when the list last heard of it. */
  const heardAt = useRef({ x: 0, y: 0 });

  const start = ({ operation: { source, position, activatorEvent } }: DragStartEvent) => {
    if (!source?.element) return;
    pointerAt.current = null;
    heardAt.current = position.initial;
    onStart({
      strip: String(source.id),
      rowHeight: source.element.getBoundingClientRect().height,
      by: kindOf(activatorEvent),
    });
  };
  const point = (to: { readonly x: number; readonly y: number }, operation: DragMoveEvent['operation']) => {
    const { position, shape } = operation;
    heardAt.current = to;
    const isBeside = shape && Math.abs(to.x - position.initial.x) > shape.initial.boundingRectangle.width;
    pointerAt.current = isBeside ? null : to.y;
    onPoint(pointerAt.current);
  };
  const move = (event: DragMoveEvent) => {
    if (event.nativeEvent instanceof KeyboardEvent) {
      // It would move by some pixels.
      event.preventDefault();
      onStep(event.nativeEvent.key === 'ArrowUp' ? -1 : 1);
    } else if (event.to) {
      point(event.to, event.operation);
    }
  };
  const end = ({ canceled, nativeEvent, operation }: DragEndEvent) => {
    if (!canceled && nativeEvent instanceof PointerEvent) {
      // The library tells of moves once in a frame, and forgets the last one if the pointer is let go before that. A quick hand or
      // a busy computer would drop the row where the pointer was before. If it has rested since, what is shown counts: the list
      // can have moved under it to make room. A px can be rounding.
      const { clientX: x, clientY: y } = nativeEvent;
      const { current: heard } = heardAt;
      if (Math.max(Math.abs(x - heard.x), Math.abs(y - heard.y)) > 1) point({ x, y }, operation);
    }
    onEnd(!canceled ? 'dropped' : nativeEvent ? 'canceled' : 'left');
  };

  const isDragged = drag !== null;
  // The list scrolls by itself while a row is held near its end.
  useEffect(() => {
    if (!isDragged) return;
    const onScroll = () => pointerAt.current !== null && onPoint(pointerAt.current);
    window.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => window.removeEventListener('scroll', onScroll, { capture: true });
  }, [isDragged, onPoint]);

  // A space bar that is held would pick the row up and put it down in turn.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const isOnRow = event.target instanceof Element && event.target.matches('[data-handle]');
      if (!isOnRow || !event.repeat || event.code !== 'Space') return;
      event.preventDefault();
      // Before the library, which listens on the document.
      event.stopPropagation();
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, []);

  return (
    <DragDropProvider
      sensors={SENSORS}
      plugins={PLUGINS}
      onDragStart={start}
      onDragMove={move}
      onDragEnd={end}
    >
      {children}
      {drag?.by === 'keyboard' && (
        <>
          <LiftedAtLanding drag={drag} />
          <EndedElsewhere />
        </>
      )}
      <DragOverlay>{lifted}</DragOverlay>
    </DragDropProvider>
  );
}

/** For the element that shows where the row would land. */
export const LANDING = { 'data-landing': true };

/** Puts the lifted row where it would land, as no pointer does that. */
function LiftedAtLanding({ drag }: { readonly drag: RowDrag }) {
  const manager = useDragDropManager();
  useLayoutEffect(() => {
    const landing = document.querySelector('[data-landing]');
    if (!landing || !manager) return;
    landing.scrollIntoView({ block: 'nearest' });
    const { x } = manager.dragOperation.position.initial;
    // A closed color is higher than a row, and has its name at the top.
    const y = landing.getBoundingClientRect().bottom - drag.rowHeight / 2;
    manager.actions.move({ to: { x, y }, propagate: false });
  }, [manager, drag]);
  return null;
}

/** Ends the drag when the keyboard goes somewhere else. The library would still take all keys for the row. */
function EndedElsewhere() {
  const manager = useDragDropManager();
  const leave = useEffectEvent(() => {
    manager?.actions.stop({ canceled: true });
  });
  const isPressed = usePressElsewhere(null, leave);
  useEffect(() => {
    const onFocus = ({ target }: FocusEvent) => {
      // It is also brought back to the row, with the whole window.
      const isElsewhere = target !== manager?.dragOperation.source?.element;
      if (isElsewhere && !isPressed.current) leave();
    };
    window.addEventListener('focusin', onFocus);
    return () => window.removeEventListener('focusin', onFocus);
  }, [manager, isPressed]);
  return null;
}

/** The props of the part of a row that can be dragged. */
export const useRowDrag = (strip: StripKey) => ({
  ref: useDraggable({ id: strip }).ref,
  'data-handle': true,
});

function kindOf(event: Event | null): RowDrag['by'] {
  if (event instanceof KeyboardEvent) return 'keyboard';
  return event instanceof PointerEvent && event.pointerType === 'touch' ? 'finger' : 'mouse';
}
