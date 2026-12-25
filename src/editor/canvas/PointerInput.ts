import type { GroupId } from '../../core/brand.ts';
import type { Point } from '../../core/geometry/space.ts';
import { isKeyboardOnCanvas } from './keyboardFocus.ts';
import type { Scene } from './scene.ts';
import { type CanvasTarget, type Precision, reachAt, targetAt } from './targets.ts';
import type { CanvasPointer, CanvasTool, Cursor, Drag, Press } from './tool.ts';
import type { Viewport } from './Viewport.ts';

/** px in the window that a press may move and still be a click, and how far apart two clicks are a double click. */
const CLICK_DISTANCE: Readonly<Record<Precision, number>> = { fine: 4, coarse: 10 };
/** ms between two clicks. */
const DOUBLE_CLICK = 500;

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
  #isSpaceHeld = false;

  constructor(container: HTMLElement, options: PointerInputOptions) {
    this.#container = container;
    this.#options = options;
    const { signal } = this.#listening;
    container.addEventListener('pointerdown', (event) => this.#down(event), { signal });
    container.addEventListener('pointermove', (event) => this.#move(event), { signal });
    container.addEventListener('pointerleave', () => this.#hover(null), { signal });
    // These can happen anywhere in the window.
    window.addEventListener('pointerup', (event) => this.#up(event), { signal });
    window.addEventListener('pointercancel', (event) => this.#lost(event), { signal });
    window.addEventListener('blur', () => this.#releaseSpace(), { signal });
    // Before any shortcut, because Escape is for the drag then.
    window.addEventListener('keydown', (event) => this.#keyDown(event), { signal, capture: true });
    window.addEventListener('keyup', ({ key }) => key === ' ' && this.#releaseSpace(), { signal });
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

  cancel(): void {
    this.#active?.drag?.cancel();
    this.#active = null;
  }

  #down(event: PointerEvent): void {
    if (event.pointerType === 'touch') {
      this.#touches.add(event.pointerId);
      if (this.#touches.size > 1) {
        this.cancel();
        return;
      }
    }
    if (event.button !== 0 || this.#isSpaceHeld) return;
    const from = this.#pointer(event);
    this.#active = {
      pointerId: event.pointerId,
      from,
      press: this.#options.tool().press(from),
      drag: null,
    };
  }

  #move(event: PointerEvent): void {
    const active = this.#active;
    if (!active) {
      if (event.buttons === 0 && event.pointerType !== 'touch') this.#hover(this.#pointer(event));
      return;
    }
    if (event.pointerId !== active.pointerId) return;
    let { drag } = active;
    if (!drag) {
      if (isSamePlace(active.from.event, event)) return;
      drag = active.press.drag?.() ?? null;
      if (!drag) {
        // It is a pan now, and no click any more.
        this.#active = null;
        return;
      }
      this.#container.setPointerCapture(event.pointerId);
      this.#active = { ...active, drag };
    }
    drag.move(this.#pointer(event));
  }

  #up(event: PointerEvent): void {
    this.#touches.delete(event.pointerId);
    const active = this.#active;
    if (active?.pointerId !== event.pointerId) return;
    this.#active = null;
    if (active.drag) active.drag.drop(this.#pointer(event));
    else active.press.click?.(this.#isDoubleClick(event));
    // What is under the mouse can be something else now.
    if (event.pointerType !== 'touch' && this.#options.viewport().isOver(event)) {
      this.#hover(this.#pointer(event));
    }
  }

  #isDoubleClick(event: PointerEvent): boolean {
    const last = this.#lastClick;
    const isDouble =
      last !== null && event.timeStamp - last.timeStamp < DOUBLE_CLICK && isSamePlace(last, event);
    // A third click is the first one again.
    this.#lastClick = isDouble ? null : event;
    return isDouble;
  }

  #lost(event: PointerEvent): void {
    this.#touches.delete(event.pointerId);
    if (this.#active?.pointerId === event.pointerId) this.cancel();
  }

  #keyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.#active?.drag) {
      event.stopPropagation();
      this.cancel();
    }
    if (event.key === ' ' && isKeyboardOnCanvas(event)) {
      event.preventDefault();
      this.#isSpaceHeld = true;
      this.#showCursor('pan');
    }
  }
  #releaseSpace(): void {
    this.#isSpaceHeld = false;
  }

  #hover(pointer: CanvasPointer | null): void {
    if (this.#isSpaceHeld) return;
    this.#showCursor(this.#options.tool().hover(pointer));
  }
  #showCursor(cursor: Cursor): void {
    this.#container.dataset.cursor = cursor;
  }

  #pointer(event: PointerEvent): CanvasPointer {
    const viewport = this.#options.viewport();
    const at: Point<'canvas'> = viewport.toCanvas(event);
    const precision = precisionOf(event);
    const target = (besides?: GroupId): CanvasTarget | null =>
      targetAt(this.#options.scene(), at, reachAt(viewport.zoom, precision), besides);
    return { at, target, precision, screenPx: 1 / viewport.zoom, event };
  }
}

export const precisionOf = ({ pointerType }: PointerEvent): Precision =>
  pointerType === 'touch' ? 'coarse' : 'fine';

/** Whether the pointer is still close enough to where it was for a click. */
export const isSamePlace = (from: PointerEvent, to: PointerEvent): boolean =>
  Math.hypot(to.clientX - from.clientX, to.clientY - from.clientY) <= CLICK_DISTANCE[precisionOf(to)];
