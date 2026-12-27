import type { Point } from '../../core/geometry/space.ts';
import { isKeyboardOnCanvas } from './keyboardFocus.ts';
import { endMotion } from './motion.ts';
import { isSamePlace, precisionOf } from './precision.ts';
import type { Scene } from './scene.ts';
import { reachAt, targetAt } from './targets.ts';
import type { CanvasPointer, CanvasTool, Cursor, Drag, Press } from './tool.ts';
import type { Viewport } from './Viewport.ts';

/** ms between the two clicks of a double click. */
export const DOUBLE_CLICK = 500;

/** The mouse button with the wheel. */
const MIDDLE = 1;

interface ActivePress {
  readonly pointerId: number;
  readonly from: CanvasPointer;
  readonly press: Press;
  readonly drag: Drag | null;
}

interface PointerInputOptions {
  readonly viewport: () => Viewport;
  readonly scene: () => Scene;
  readonly tool: () => CanvasTool;
}

/**
 * Turns pointer events on the canvas into hovers, clicks and drags of the tool, and says when they are for the viewport
 * instead: on empty canvas, with two fingers, with the middle mouse button, and while the space bar is held.
 */
export class PointerInput {
  readonly #container: HTMLElement;
  readonly #options: PointerInputOptions;
  readonly #listening = new AbortController();
  readonly #touches = new Set<number>();
  #active: ActivePress | null = null;
  #lastClick: PointerEvent | null = null;
  /** The last one that was let go after a press on the canvas. */
  #lastHere: PointerEvent | null = null;
  /** Whether the next click belongs to a press on the canvas, even if something else is in that place by then. */
  #isClickForCanvas = false;
  /** The last one that was let go beside the canvas, or on something in front of it. */
  #lastElsewhere: PointerEvent | null = null;
  #isSpaceHeld = false;
  #isShiftHeld = false;
  /** The mouse or the pen is pressed and moves the view. So nothing is about to happen to what is under it. */
  #isPanning = false;
  /** Whether a key was the last thing that someone pressed or moved. Shift goes with a click. */
  #isKeyLast = false;
  /** The tool that was told last where the pointer is. */
  #hovered: CanvasTool | null = null;
  /** The last move that something could be marked for. null if the mouse isn't there any more, or marks have to wait. */
  #resting: PointerEvent | null = null;

  constructor(container: HTMLElement, options: PointerInputOptions) {
    this.#container = container;
    this.#options = options;
    const { signal } = this.#listening;
    container.addEventListener('pointerdown', (event) => this.#down(event), { signal });
    container.addEventListener('pointermove', (event) => this.#move(event), { signal });
    // A finger that is lifted leaves too, but it was never there to hover.
    container.addEventListener(
      'pointerleave',
      (event) => event.pointerType !== 'touch' && this.#hover(null),
      {
        signal,
      },
    );
    // These can happen anywhere in the window.
    window.addEventListener('pointerup', (event) => this.#up(event), { signal });
    window.addEventListener('pointercancel', (event) => this.#lost(event), { signal });
    window.addEventListener('blur', () => this.#releaseKeys(), { signal });
    // Before any shortcut.
    window.addEventListener('keydown', (event) => this.#keyDown(event), { signal, capture: true });
    window.addEventListener('keyup', (event) => this.#keyUp(event), { signal });
    // Before anything else hears of them.
    const before = { signal, capture: true };
    window.addEventListener('pointerdown', (event) => this.#downAnywhere(event), before);
    window.addEventListener('mousedown', (event) => this.#keepFromNewBar(event), before);
    window.addEventListener('click', (event) => this.#keepFromNewBar(event), before);
    // Otherwise Windows starts to scroll.
    container.addEventListener('mousedown', (e) => e.button === MIDDLE && e.preventDefault(), {
      signal,
      capture: true,
    });
  }

  destroy(): void {
    this.cancel();
    this.#listening.abort();
  }

  /** Whether an event of the mouse, the wheel or a finger moves the view. */
  mayPan(event: Event): boolean {
    if (this.#active?.press.drag) return false;
    if (event instanceof WheelEvent || !(event instanceof MouseEvent)) return true;
    // A click with Ctrl opens the context menu on a Mac.
    return event.button === MIDDLE || (event.button === 0 && !event.ctrlKey);
  }

  /** Ends what is pressed or dragged, as if it had never begun. */
  cancel(): void {
    this.#active?.drag?.cancel();
    this.#active = null;
  }

  /** The mouse hasn't moved, but what a press does there can be something else now. */
  lookAgain(): void {
    if (this.#resting && !this.#active) this.#hover(this.#pointer(this.#resting));
  }

  /** Marks nothing until the mouse moves, because a mark could hide what has just changed under it. */
  lookAway(): void {
    this.#hover(null);
  }

  /** The same if a key has changed it. After a click or a drag, the mouse is told what is there now. */
  lookAwayAfterKey(): void {
    if (this.#isKeyLast) this.lookAway();
  }

  /** Another tool takes over. What is pressed, moving or marked is about the one before. */
  changeTool(): void {
    this.cancel();
    endMotion();
    this.#hovered?.hover(null);
    this.#hovered = null;
    this.#resting = null;
    this.#showCursor('pan');
  }

  #downAnywhere(event: PointerEvent): void {
    this.#isKeyLast = false;
    // The second half of a double click is meant for what the first one was on.
    this.#isClickForCanvas = isRightAfter(this.#lastHere, event);
  }

  /** A press on the canvas can bring up a bar or a panel in the same place, and its buttons aren't what was clicked. */
  #keepFromNewBar(event: MouseEvent): void {
    // The keyboard clicks too, but not in a place.
    if (!this.#isClickForCanvas || event.detail === 0 || this.#isInCanvas(event)) return;
    event.stopPropagation();
    event.preventDefault();
  }

  #down(event: PointerEvent): void {
    this.#isShiftHeld = event.shiftKey;
    this.#container.dataset.byMouse = '';
    // Whatever is pressed is where the design has it.
    endMotion();
    if (event.pointerType === 'touch') {
      // A mouse that is still there has nothing to do with what fingers see.
      if (this.#resting) this.#hover(null);
      this.#touches.add(event.pointerId);
      if (this.#touches.size > 1) {
        this.cancel();
        return;
      }
    }
    // A finger can come down while the mouse drags something.
    this.cancel();
    if (event.button === MIDDLE || (event.button === 0 && this.#isSpaceHeld)) this.#startPan();
    else if (event.button === 0) this.#startPress(event);
  }

  #startPress(event: PointerEvent): void {
    // The first click of a double click has closed what was here, and the second one isn't meant for the canvas.
    if (isRightAfter(this.#lastElsewhere, event)) return;
    const from = this.#pointer(event);
    const press = this.#options.tool().press(from, isRightAfter(this.#lastClick, event));
    this.#active = { pointerId: event.pointerId, from, press, drag: null };
  }

  #move(event: PointerEvent): void {
    this.#isShiftHeld = event.shiftKey;
    this.#isKeyLast = false;
    const active = this.#active;
    if (!active) {
      if (event.pointerType === 'touch') return;
      if (event.buttons === 0) {
        this.#isPanning = false;
        this.#hover(this.#pointer(event));
      } else {
        // A pan, or a drag that began beside the canvas and has marks of its own.
        this.#resting = null;
      }
      return;
    }
    if (event.pointerId !== active.pointerId) return;
    // The button was let go where the page couldn't hear it. A pen has none while it is over the canvas.
    if (event.buttons === 0 && event.pointerType === 'mouse') {
      this.cancel();
      return;
    }
    let { drag } = active;
    if (!drag) {
      if (isSamePlace(active.from.event, event)) return;
      drag = active.press.drag?.() ?? null;
      if (!drag) {
        // It is no click any more.
        this.#active = null;
        this.#startPan();
        return;
      }
      this.#container.setPointerCapture(event.pointerId);
      this.#active = { ...active, drag };
    }
    drag.move(this.#pointer(event));
  }

  #up(event: PointerEvent): void {
    this.#isShiftHeld = event.shiftKey;
    this.#isKeyLast = false;
    this.#touches.delete(event.pointerId);
    const active = this.#active;
    if (active?.pointerId === event.pointerId) {
      this.#active = null;
      this.#lastHere = event;
      // Only once a finger is lifted, browsers send what a mouse would have sent.
      this.#isClickForCanvas = event.pointerType === 'touch';
      if (active.drag) active.drag.drop(this.#pointer(event));
      // A quick move that leaves the canvas at once is only heard here.
      else if (isSamePlace(active.from.event, event)) active.press.click?.(this.#isDoubleClick(event));
    } else {
      const isHere = this.#isInCanvas(event);
      this.#lastElsewhere = isHere ? null : event;
      // It began beside the canvas, and what it does there is still to come. So nothing is marked yet.
      if (!this.#isPanning) {
        if (isHere && event.pointerType !== 'touch') this.#resting = event;
        return;
      }
    }
    this.#isPanning = false;
    // What is under the mouse can be something else now.
    if (event.pointerType !== 'touch' && this.#options.viewport().isOver(event)) {
      this.#hover(this.#pointer(event));
    }
  }

  #startPan(): void {
    this.#isPanning = true;
    this.#hover(null);
  }

  #isDoubleClick(event: PointerEvent): boolean {
    const last = this.#lastClick;
    this.#lastClick = event;
    return isRightAfter(last, event);
  }

  #lost(event: PointerEvent): void {
    this.#touches.delete(event.pointerId);
    if (this.#active?.pointerId === event.pointerId) this.cancel();
  }

  #keyDown(event: KeyboardEvent): void {
    this.#noticeShift(event);
    // For browsers, Shift is a key like any other, but here it goes with a click.
    if (event.key !== 'Shift') {
      this.#isKeyLast = true;
      delete this.#container.dataset.byMouse;
    }
    if (this.#active) {
      if (event.key === 'Escape') this.cancel();
      // A shortcut could change what is pressed or being dragged.
      event.stopPropagation();
      event.preventDefault();
      return;
    }
    if (event.key === ' ' && isKeyboardOnCanvas(event)) {
      event.preventDefault();
      this.#isSpaceHeld = true;
      this.#showCursor('pan');
      this.lookAgain();
    }
  }
  #keyUp(event: KeyboardEvent): void {
    this.#noticeShift(event);
    if (event.key === ' ') this.#releaseSpace();
  }
  #releaseSpace(): void {
    if (!this.#isSpaceHeld) return;
    this.#isSpaceHeld = false;
    this.lookAgain();
  }
  #releaseKeys(): void {
    this.#releaseSpace();
    this.#noticeShift({ shiftKey: false });
  }
  /** With Shift, a click can mean something else, also where the mouse is already. */
  #noticeShift({ shiftKey }: Pick<KeyboardEvent, 'shiftKey'>): void {
    if (this.#isShiftHeld === shiftKey) return;
    this.#isShiftHeld = shiftKey;
    this.lookAgain();
  }

  #hover(pointer: CanvasPointer | null): void {
    this.#resting = pointer?.event ?? null;
    this.#hovered = this.#options.tool();
    // With the space bar, a press does nothing to what is there.
    this.#showCursor(this.#hovered.hover(this.#isSpaceHeld ? null : pointer));
  }
  #showCursor(cursor: Cursor): void {
    this.#container.dataset.cursor = cursor;
  }

  #isInCanvas({ target }: Event): boolean {
    return target instanceof Node && this.#container.contains(target);
  }

  #pointer(event: PointerEvent): CanvasPointer {
    const viewport = this.#options.viewport();
    const at: Point<'canvas'> = viewport.toCanvas(event);
    const precision = precisionOf(event);
    const target = () => targetAt(this.#options.scene(), at, reachAt(viewport.zoom, precision));
    return { at, target, precision, screenPx: 1 / viewport.zoom, isShiftHeld: this.#isShiftHeld, event };
  }
}

/** Whether both can be parts of one double click. */
const isRightAfter = (last: PointerEvent | null, event: PointerEvent): boolean =>
  last !== null && event.timeStamp - last.timeStamp < DOUBLE_CLICK && isSamePlace(last, event);
