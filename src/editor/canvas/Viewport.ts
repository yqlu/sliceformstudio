import { type Selection, select } from 'd3-selection';
import { type ZoomBehavior, type ZoomTransform, zoom, zoomIdentity, zoomTransform } from 'd3-zoom';
import { type Affine, apply, invert, type Point } from '../../core/geometry/space.ts';
import type { Box } from '../drawing/box.ts';
import { lineWidths } from './lineWidths.ts';

type View = Affine<'canvas', 'screen'>;

const MIN_ZOOM = 0.02;
const MAX_ZOOM = 20;
/** What a press on a zoom button or its key multiplies the zoom by. */
export const ZOOM_STEP = 1.4;
/** px on the screen that an arrow key moves the view. */
export const PAN_STEP = 80;
/** What zoom to fit leaves free on each side, as a part of the width or height. */
const FIT_MARGIN = 0.05;
/** px on the screen that `reveal` leaves free: as high as the bars at the bottom with the line of keys above them. */
const REVEAL_MARGIN = 80;
/** Zoom to fit doesn't blow up a design of a few tiles more than this. */
const MAX_FIT_ZOOM = 1.5;
/** While zooming a layer further than this, it is drawn again, so that it never gets too coarse. */
const MAX_STRETCH = 2;

interface ViewportParts {
  /** The part of the page that shows the canvas. It listens to the wheel, the mouse and touches. */
  readonly container: HTMLElement;
  /** Fills the container and holds the drawing. */
  readonly layer: HTMLElement;
  /** What is drawn in canvas coordinates. */
  readonly world: SVGGElement;
}
interface ViewportOptions {
  /** Whether a press on the canvas or a turn of the wheel is for the viewport. */
  readonly mayMove: (event: Event) => boolean;
  /** The view after a gesture. */
  readonly onView: (view: View) => void;
  /** The view at each step of a gesture, for something beside the layer that has to move along. */
  readonly onMove?: (view: View) => void;
  /** What zoom to fit shows. */
  readonly bounds: () => Box | null;
  /** Too large to draw again for each frame. */
  readonly isLarge: () => boolean;
}

/**
 * Pans and zooms. During a gesture, the layer with the finished drawing is moved, which React knows nothing about. The
 * drawing itself only changes at the end. A small drawing is still painted for each frame, which keeps its lines sharp. A
 * large one becomes a layer of the graphics card, and gets sharp again at the end.
 */
export class Viewport {
  readonly #parts: ViewportParts;
  readonly #options: ViewportOptions;
  readonly #selection: Selection<HTMLElement, unknown, null, undefined>;
  readonly #zoom: ZoomBehavior<HTMLElement, unknown>;
  readonly #resizing: ResizeObserver;
  #size: { readonly width: number; readonly height: number };
  /** The view for which the drawing was made. */
  #drawn: ZoomTransform = zoomIdentity;
  #isFitted = false;

  constructor(parts: ViewportParts, options: ViewportOptions) {
    this.#parts = parts;
    this.#options = options;
    this.#size = this.#measure();
    this.#zoom = zoom<HTMLElement, unknown>()
      .scaleExtent([MIN_ZOOM, MAX_ZOOM])
      .filter(options.mayMove)
      .on('start', () => {
        if (options.isLarge()) parts.layer.style.willChange = 'transform';
      })
      .on('zoom', ({ transform }: { readonly transform: ZoomTransform }) => this.#follow(transform))
      .on('end', () => this.#settle());
    parts.container.addEventListener('touchstart', countOwnTouches, { capture: true, passive: true });
    this.#selection = select(parts.container);
    // A double click is two clicks on tiles, and nothing else.
    this.#selection.call(this.#zoom).on('dblclick.zoom', null);
    this.#resizing = new ResizeObserver(() => this.#resized());
    this.#resizing.observe(parts.container);
    this.#draw(this.#transform);
  }

  destroy(): void {
    this.#resizing.disconnect();
    this.#selection.on('.zoom', null);
    this.#parts.container.removeEventListener('touchstart', countOwnTouches, { capture: true });
  }

  /** Right now, also in the middle of a gesture. */
  get view(): View {
    const { k, x, y } = this.#transform;
    return { a: k, b: 0, c: 0, d: k, e: x, f: y };
  }
  /** Of the part of the page that shows the canvas, in px. */
  get size(): { readonly width: number; readonly height: number } {
    return this.#size;
  }

  get zoom(): number {
    return this.#transform.k;
  }

  /** From a place in the window, as pointer events give it. */
  toCanvas({ clientX, clientY }: { readonly clientX: number; readonly clientY: number }): Point<'canvas'> {
    const { left, top } = this.#parts.container.getBoundingClientRect();
    return apply(invert(this.view), { x: clientX - left, y: clientY - top });
  }

  get middle(): Point<'canvas'> {
    const { width, height } = this.#size;
    return apply(invert(this.view), { x: width / 2, y: height / 2 });
  }

  /** Whether a place in the window is on the canvas and not on something in front of it. */
  isOver({ clientX, clientY }: { readonly clientX: number; readonly clientY: number }): boolean {
    return this.#parts.container.contains(document.elementFromPoint(clientX, clientY));
  }
  /** The same, but messages and bars don't count. What is let go there lands under them. */
  isInside({ clientX, clientY }: { readonly clientX: number; readonly clientY: number }): boolean {
    const { left, right, top, bottom } = this.#parts.container.getBoundingClientRect();
    return clientX >= left && clientX < right && clientY >= top && clientY < bottom;
  }

  focus(): void {
    this.#parts.container.focus({ preventScroll: true });
  }

  /** All of the design, in the middle. An empty canvas has its origin there, at 1:1. */
  fit(): void {
    this.fitTo(this.#options.bounds() ?? { left: 0, top: 0, right: 0, bottom: 0 });
    this.#isFitted = true;
  }

  /**
   * Puts a part of the canvas in the middle, as large as it can be. `covered` is how many px at the bottom lie behind
   * something. The middle is that of the rest then.
   */
  fitTo(box: Box, covered = 0): void {
    const { width, height } = this.#size;
    const room = (size: number) => size * (1 - 2 * FIT_MARGIN);
    const scale = Math.min(room(width) / (box.right - box.left), room(height) / (box.bottom - box.top));
    this.#center(box, Number.isFinite(scale) ? Math.min(MAX_FIT_ZOOM, scale) : 1, covered);
  }

  /** At 1:1. The middle of the canvas stays where it is, unless nobody would see anything of the design then. */
  showActualSize(): void {
    this.#zoom.scaleTo(this.#selection, 1);
    const box = this.#options.bounds();
    if (box && !this.#isInView(box)) this.#center(box, 1);
  }

  /** Whether `reveal` can bring all of a box into view, or only a part because it is too large at this zoom. */
  hasRoomFor({ left, right, top, bottom }: Box): boolean {
    const { width, height } = this.#size;
    const isEnough = (room: number, size: number) => size * this.zoom <= room - 2 * REVEAL_MARGIN;
    return isEnough(width, right - left) && isEnough(height, bottom - top);
  }

  /** Moves the view no further than it takes to have all of a box in it. */
  reveal({ left, right, top, bottom }: Box): void {
    const { k, x, y } = this.#transform;
    const missing = (from: number, to: number, size: number) =>
      Math.max(REVEAL_MARGIN - from, Math.min(0, size - REVEAL_MARGIN - to));
    const { width, height } = this.#size;
    this.panBy(missing(k * left + x, k * right + x, width), missing(k * top + y, k * bottom + y, height));
  }

  /** The middle of the canvas stays where it is. */
  zoomBy(factor: number): void {
    this.#zoom.scaleBy(this.#selection, factor);
  }
  /** px on the screen. */
  panBy(x: number, y: number): void {
    const { k } = this.#transform;
    this.#zoom.translateBy(this.#selection, x / k, y / k);
  }

  get #transform(): ZoomTransform {
    return zoomTransform(this.#parts.container);
  }
  /** Whether any part of a box is on the screen. */
  #isInView({ left, right, top, bottom }: Box): boolean {
    const { k, x, y } = this.#transform;
    const { width, height } = this.#size;
    return k * right + x > 0 && k * left + x < width && k * bottom + y > 0 && k * top + y < height;
  }
  #center({ left, right, top, bottom }: Box, zoom: number, covered = 0): void {
    const { width, height } = this.#size;
    const [x, y] = [(left + right) / 2, (top + bottom) / 2];
    const to = zoomIdentity.translate(width / 2 - zoom * x, (height - covered) / 2 - zoom * y).scale(zoom);
    this.#zoom.transform(this.#selection, to);
  }

  #follow(to: ZoomTransform): void {
    this.#isFitted = false;
    this.#options.onMove?.(this.view);
    const from = this.#drawn;
    const stretch = to.k / from.k;
    if (stretch > MAX_STRETCH || stretch < 1 / MAX_STRETCH) {
      this.#draw(to);
      return;
    }
    const [x, y] = [to.x - from.x * stretch, to.y - from.y * stretch];
    this.#parts.layer.style.transform = `translate(${x}px,${y}px) scale(${stretch})`;
  }

  #settle(): void {
    this.#parts.layer.style.willChange = '';
    this.#draw(this.#transform);
    this.#options.onView(this.view);
  }

  #draw(transform: ZoomTransform): void {
    const { layer, world } = this.#parts;
    layer.style.transform = '';
    world.setAttribute('transform', transform.toString());
    if (transform.k !== this.#drawn.k || !world.style.length) setLineWidths(world, transform.k);
    this.#drawn = transform;
  }

  #measure() {
    const { clientWidth: width, clientHeight: height } = this.#parts.container;
    return { width, height };
  }
  /** What was in the middle stays there. If all of the design was in view, it still is. */
  #resized(): void {
    const before = this.#size;
    this.#size = this.#measure();
    const { width, height } = this.#size;
    if (width === before.width && height === before.height) return;
    if (this.#isFitted) this.fit();
    else this.panBy((width - before.width) / 2, (height - before.height) / 2);
  }
}

/**
 * d3-zoom takes all fingers on the page for its own, also one that rests beside the canvas. Those on the canvas have the
 * container as their target, because nothing in it takes the pointer.
 */
function countOwnTouches(event: TouchEvent): void {
  Object.defineProperty(event, 'touches', { value: event.targetTouches });
}

function setLineWidths({ style }: SVGGElement, zoom: number): void {
  const { strand, edge, handle } = lineWidths(zoom);
  // With a unit, because Firefox only calculates widths that have one.
  style.setProperty('--strand-width', `${strand}px`);
  style.setProperty('--edge-width', `${edge}px`);
  style.setProperty('--handle-width', `${handle}px`);
  style.setProperty('--screen-px', `${1 / zoom}px`);
}

let current: Viewport | null = null;

/** The one on the page, for buttons, shortcuts and tiles that come from the palette. */
export const currentViewport = (): Viewport | null => current;
export const setCurrentViewport = (viewport: Viewport | null): void => {
  current = viewport;
};
