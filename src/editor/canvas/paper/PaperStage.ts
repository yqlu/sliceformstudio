import type { HexColor } from '../../../core/brand.ts';
import { EDGE_UNIT } from '../../../core/geometry/numeric.ts';
import type { Lamp, Rgb } from '../../../core/paper/paperLight.ts';
import type { PaperBox, PaperMesh } from '../../../core/paper/paperModel.ts';
import { type PaperStrip, paperHeight, paperOf } from '../../../core/paper/paperStrips.ts';
import { liftFor, slitFor } from '../../../core/paper/shape.ts';
import { solidOf } from '../../../core/paper/solid.ts';
import type {
  PictureShows,
  PictureSize,
  PictureWatch,
  ShownPaper,
  ShownSolid,
} from '../../tracing/shownPaper.ts';
import { type StripKey, type StripView, stripKey } from '../../tracing/stripView.ts';
import { colorName, UNPAINTED } from '../../tracing/swatches.ts';
import type { Viewport } from '../Viewport.ts';
import type { FinePart, FinePicture } from './FinePicture.ts';
import { PaperCamera, STRIDE, shapedAs } from './PaperCamera.ts';
import { PaperRenderer } from './PaperRenderer.ts';
import { shineOf, TABLES } from './table.ts';
import type { Delivery, Lifted, Order } from './worker.ts';
// Its code is a part of this file, so that it can start without a connection too.
import PaperWorker from './worker.ts?worker&inline';

/**
 * Straight behind the design as the camera first sees it, and about as high. So its gleam on the table is around the design, and what is
 * symmetric has symmetric shade.
 */
const LAMP: Lamp = { around: Math.PI / 2, up: 0.95, share: 0.45 };
/** px of the design. That is 0.15 mm if a piece is cut with the usual settings, like strong paper. */
const THICKNESS = 0.42;

/** ms after the last step of a slider that the graphics card can follow by itself, until the paper is made anew */
const PAUSE = 120;
/** ms. If a browser gives a graphics card back that it has taken away, it does so much sooner. */
const GIVEN_BACK = 5000;

/** ms that the first flight waits for the light and the picture of the table. With a slow connection, it goes without. */
const PATIENCE = 10_000;

/** ms from one frame to the next on most screens. Strips and light are a fifth closer to where they should be after each. */
const FRAME = 1000 / 60;

/** px. Larger pictures are drawn in parts, because a graphics card can't have any size at once. */
const PART = 1600;

const linear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const rgbOf = (hex: string): Rgb => {
  const channel = (i: number) => linear(Number.parseInt(hex.slice(i, i + 2), 16) / 255);
  return [channel(1), channel(3), channel(5)];
};
/** From a style, as rgb(1, 2, 3) */
const rgbIn = (style: string): Rgb => {
  const [red = 0, green = 0, blue = 0] = (style.match(/[\d.]+/g) ?? []).map((one) =>
    linear(Number(one) / 255),
  );
  return [red, green, blue];
};
/** Paper never gives back all of the light. */
const tame = ([red, green, blue]: Rgb): Rgb => [
  Math.min(0.88, red),
  Math.min(0.88, green),
  Math.min(0.88, blue),
];

const [RED, GREEN, BLUE] = rgbOf(UNPAINTED);
/**
 * Strips that something isn't about look like paper without paint, a bit lighter, as in the shader. In dark mode, too: the darker gray
 * of the flat view gets even darker in the light here, and can hardly be told from the table.
 */
const GRAY = tame([RED * 1.25, GREEN * 1.25, BLUE * 1.25]);

/** As strip view and its list call it */
interface KeyedStrip extends PaperStrip {
  readonly key: StripKey;
}

/** Paper that the worker was asked for */
interface Asked {
  readonly id: number;
  readonly view: StripView;
  readonly paper: readonly KeyedStrip[];
}

/** The same once it is there */
interface Laid extends Asked {
  readonly mesh: PaperMesh;
  readonly free: Float32Array;
}

/** Whether a design makes the same paper as before. Its colors and the height only change the light. */
const isSamePaper = (one: StripView, other: StripView): boolean =>
  one.traced === other.traced && one.design.groups === other.design.groups;

/** Whether only the ends of the strips are longer or shorter. From 0 or to 0, they aren't there on one side. */
function isOnlyLonger({ design: one }: StripView, { design: other }: StripView): boolean {
  const isSame = one.palette === other.palette && one.groups === other.groups && one.links === other.links;
  return isSame && one.settings.extension > 0 && other.settings.extension > 0;
}

/** A canvas that is too large for a browser stays empty. Whoever wants the picture should know before it is drawn. */
function canHold(context: CanvasRenderingContext2D): boolean {
  const [x, y] = [context.canvas.width - 1, context.canvas.height - 1];
  context.fillRect(x, y, 1, 1);
  return context.getImageData(x, y, 1, 1).data[3] === 255;
}

/** Strips that something beside the canvas is about, and a color that someone tries out for them. */
export interface PointedOut {
  readonly strips: readonly StripKey[];
  readonly as?: HexColor | null;
}

/** Once is enough to see that this is the design from the flat view. After that, it would only keep people waiting. */
let hasFlown = false;

/** The strips of a design as paper that stands on a table. */
export class PaperStage implements ShownPaper {
  readonly #canvas: HTMLCanvasElement;
  readonly #renderer: PaperRenderer;
  readonly #camera = new PaperCamera();
  readonly #resizing: ResizeObserver;
  readonly #listening = new AbortController();
  readonly #pointers = new Map<number, { x: number; y: number }>();
  readonly #worker: Worker;
  /** The last design that it was told of */
  #view: StripView | null = null;
  #asked: Asked | null = null;
  /** The one that can be seen */
  #paper: readonly KeyedStrip[] | null = null;
  #seen: StripView | null = null;
  /** New paper for one that can be seen. It waits for its light, or that would go off and on. */
  #waiting: Laid | null = null;
  #timer = 0;
  /** Runs while the graphics card is gone */
  #lost = 0;
  /** Of the paper, in px of the design */
  #height = 1;
  #isMeshNow = false;
  #ids = 0;
  #hasLight = false;
  #lit = 0;
  /** The light for lifted strips: which one is wanted, which one the graphics card has, one that waits for that to be out of sight, and how much of it can be seen */
  #aloft = {
    wanted: '',
    there: '',
    next: null as Extract<Delivery, { readonly kind: 'aloft' }> | null,
    risen: 0,
  };
  #shade = 0;
  /** How much of the picture of the table can be seen */
  #pictured = 0;
  #box: PaperBox | null = null;
  #flat: Viewport | null = null;
  #table: Rgb = [1, 1, 1];
  /** A blue of the app, for strips without paint while something is about them: next to others of the same gray, nobody would see them. */
  #accent: Rgb = [0, 0, 1];
  /** The colors of the last frame */
  #seenColors = '';
  /** The colors that the worker has for the light */
  #litColors = '';
  #onIndirect: (light: Float32Array<ArrayBuffer>) => void = () => {};
  #lifted: ReadonlySet<StripKey> = new Set();
  /** Whether strips take time to get to their height */
  #isGliding = true;
  #pointedOut: PointedOut | null = null;
  /** Not Float32Array: a height that is rounded never gets to where it should be, and the canvas is drawn forever. */
  #lifts = new Float64Array(0);
  #asides = new Float64Array(0);
  #isShown = false;
  /** Runs while the first flight waits for everything to be ready */
  #takeoff = 0;
  readonly #onSeen: (isSeen: boolean) => void;
  #frame = 0;
  /** When the last frame was, or 0 if nothing has moved since */
  #before = 0;
  /** ms that a frame has lately taken in which as much shade was drawn as possible, and whether the last one was such a frame */
  #load = FRAME;
  #wasFull = false;
  /** Whether a round of shade was begun while strips moved, and has too little time to be done before they rest */
  #isHalfway = false;

  /**
   * Throws if the browser can't show 3D. Calls `onBroken` if that is so later, for example because the graphics card is gone, and
   * `onSeen` when the paper comes into sight or is hidden.
   */
  constructor(canvas: HTMLCanvasElement, onBroken: () => void, onSeen: (isSeen: boolean) => void) {
    this.#canvas = canvas;
    this.#onSeen = onSeen;
    this.#renderer = new PaperRenderer(canvas);
    // Not before, because nobody would end it if that throws.
    this.#worker = new PaperWorker();
    this.#worker.onerror = onBroken;
    this.#renderer.setAside(rgbOf(UNPAINTED));
    this.#resizing = new ResizeObserver(() => this.#resize());
    this.#resizing.observe(canvas);
    this.#worker.onmessage = ({ data }: MessageEvent<Delivery>) => this.#receive(data);
    this.#listen(onBroken);
    this.#resize();
  }

  destroy(): void {
    this.#worker.terminate();
    clearTimeout(this.#timer);
    clearTimeout(this.#lost);
    clearTimeout(this.#takeoff);
    cancelAnimationFrame(this.#frame);
    this.#resizing.disconnect();
    this.#listening.abort();
    this.#renderer.destroy();
  }

  /**
   * Has the paper of a design made in the background, unless it is there already. Only what is missing: with other colors, that is
   * the light, and with another strip width nothing.
   */
  prepare(view: StripView): void {
    const asked = this.#asked;
    this.#view = view;
    const height = paperHeight(view.design.settings);
    const isNewHeight = height !== this.#height;
    this.#height = height;
    if (isNewHeight) this.#fitHeight();
    if (!asked || !isSamePaper(asked.view, view)) {
      clearTimeout(this.#timer);
      if (this.#isVisible && this.#seen && isOnlyLonger(this.#seen, view)) {
        this.#fitLength();
        this.#timer = window.setTimeout(() => this.#build(view), PAUSE);
      } else this.#build(view);
    } else if (isNewHeight || String(this.#colorsOf(asked.paper)) !== this.#litColors) this.#relight();
    this.#orderAloft();
  }

  #build(view: StripView): void {
    clearTimeout(this.#timer);
    const paper = paperOf(view.design, view.traced).map((strip) => ({ ...strip, key: stripKey(strip.ref) }));
    this.#asked = { id: ++this.#ids, view, paper };
    this.#isMeshNow = false;
    this.#order({
      kind: 'build',
      id: this.#asked.id,
      strips: paper,
      thickness: THICKNESS,
      extension: view.design.settings.extension * EDGE_UNIT,
      lamp: LAMP,
      ...this.#shining(paper),
    });
    this.#orderAloft();
  }

  /** The same for longer ends, compared with the paper that can be seen. */
  #fitLength(): void {
    const [seen, wanted] = [this.#seen, this.#view].map((view) => view?.design.settings.extension ?? 0);
    this.#renderer.setLonger(seen && wanted ? wanted / seen - 1 : 0);
    this.#wake();
  }

  /** The graphics card makes all of it higher or lower at once, and the light for that comes later. */
  #fitHeight(): void {
    if (!this.#box) return;
    this.#renderer.setRegion(this.#box, this.#height * 7);
    this.#renderer.setHeight(this.#height, LAMP);
    this.#camera.setBox(this.#box, this.#height, this.#isVisible);
    this.#wake();
  }

  /** At once if it was prepared, and else as soon as the paper is there. The light can come later. */
  show(view: StripView, flat: Viewport | null): void {
    this.#isShown = true;
    this.#flat = flat;
    this.prepare(view);
    if (this.#isMeshNow) this.#appear();
  }

  /** It is still there, so that coming back takes no time. */
  hide(): void {
    this.#isShown = false;
    this.#stopWaiting();
    this.#canvas.style.visibility = 'hidden';
    this.#onSeen(false);
    this.#pointers.clear();
    this.#wake();
  }

  /** Whether nothing moves and nothing is on its way, so that there is time for something else. */
  get isResting(): boolean {
    const { wanted, there } = this.#aloft;
    const isStill = this.#frame === 0 && !this.#renderer.isLoading;
    return this.#isMeshNow && this.#hasLight && isStill && (!wanted || wanted === there);
  }

  /** Whether all is there that would keep a flight from being smooth. */
  get #isReady(): boolean {
    return this.#isMeshNow && this.#hasLight && !this.#renderer.isLoading && this.#renderer.isSettled;
  }

  get #isVisible(): boolean {
    return this.#isShown && this.#paper !== null && this.#canvas.style.visibility === '';
  }

  /**
   * The first flight waits until all of the work is done, or it would stutter: shaders, shade and the picture of the table keep a phone
   * busy for longer than the flight takes. Whoever wants no motion, or has no graphics card, sees the paper at once.
   */
  #appear(): void {
    // Something can have changed since it was prepared, and need another shade.
    if (!this.#isVisible) this.#lift(true);
    const isFirst = !hasFlown && !this.#renderer.isSlow;
    if (!isFirst || this.#isReady || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.#appearNow();
      return;
    }
    this.#takeoff ||= window.setTimeout(() => this.#appearNow(), PATIENCE);
    this.#wake();
  }

  #appearNow(): void {
    this.#stopWaiting();
    this.#canvas.style.visibility = '';
    if (!hasFlown) {
      hasFlown = true;
      this.#renderer.waitForCard();
      if (this.#flat) this.#camera.startAsFlat(this.#flat.view);
      this.#camera.flyToFit();
    }
    this.#drawNow();
    this.#onSeen(true);
  }

  #stopWaiting(): void {
    clearTimeout(this.#takeoff);
    this.#takeoff = 0;
  }

  #order(order: Order): void {
    this.#worker.postMessage(order);
  }
  #relight(): void {
    const paper = this.#asked?.paper;
    if (!paper) return;
    this.#order({ kind: 'light', id: ++this.#ids, ...this.#shining(paper) });
    // If nothing is lifted, nobody makes that one anew.
    if (!this.#aloft.wanted) this.#aloft.there = '';
  }
  #shining(
    paper: readonly KeyedStrip[],
  ): Pick<Extract<Order, { kind: 'light' }>, 'colors' | 'table' | 'height'> {
    const colors = this.#colorsOf(paper);
    this.#litColors = String(colors);
    return { colors: colors.map(tame), table: this.#table, height: this.#height };
  }

  /** Lifted strips have other light, and leave more to the others. It comes a bit later, because nothing waits for it. */
  #orderAloft(): void {
    if (!this.#asked) return;
    const { id, paper } = this.#asked;
    const strips = paper.flatMap(({ key }, i) => (this.#lifted.has(key) ? [i] : []));
    const isSome = strips.length > 0 && strips.length < paper.length;
    // The numbers are those of this paper.
    const paint = this.#paintOf(paper);
    const unpainted = { strips: strips.filter((i) => !paint[i]), color: this.#accent };
    const key = isSome ? `${id}: ${strips}, ${unpainted.strips} in ${unpainted.color}` : '';
    if (key === this.#aloft.wanted) return;
    this.#aloft.wanted = key;
    const lifted: Lifted | null = isSome ? { key, strips, others: GRAY, unpainted } : null;
    this.#order({ kind: 'lift', lifted, isThere: key === this.#aloft.there });
  }

  #receive(delivery: Delivery): void {
    // For something that nobody wants any more
    if (!this.#asked || delivery.id < this.#asked.id) return;
    if (delivery.kind === 'paper') {
      const next = { ...this.#asked, mesh: delivery.mesh, free: delivery.free };
      if (this.#isVisible) this.#waiting = next;
      else this.#lay(next);
      return;
    }
    if (delivery.kind === 'indirect') {
      this.#onIndirect(delivery.light);
      return;
    }
    if (delivery.kind === 'aloft') {
      this.#aloft.next = delivery;
      this.#wake();
      return;
    }
    const waiting = this.#waiting;
    if (waiting) this.#lay(waiting);
    // Light for colors or a height from a moment ago is better than none for as long as a slider moves.
    this.#renderer.setLight(delivery.light, delivery.free);
    if (!this.#hasLight) this.#renderer.dropShadows();
    this.#hasLight = true;
    // Nobody has seen it without.
    if (waiting || !this.#isShown) this.#lit = 1;
    this.#wake();
  }

  /** Puts paper on the table, in the place of what was there. */
  #lay({ view, paper, mesh, free }: Laid): void {
    const before = new Map(this.#paper?.map(({ key }, i) => [key, i]));
    const kept = (values: Float64Array) =>
      Float64Array.from(paper, ({ key }) => values[before.get(key) ?? -1] ?? 0);
    [this.#lifts, this.#asides] = [kept(this.#lifts), kept(this.#asides)];
    [this.#paper, this.#seen, this.#box, this.#waiting] = [paper, view, mesh.box, null];
    [this.#isMeshNow, this.#hasLight, this.#lit] = [true, false, 0];
    if (!this.#isVisible) this.#shade = 0;
    this.#renderer.setMesh(mesh, free);
    Object.assign(this.#aloft, { there: '', risen: 0 });
    this.#fitHeight();
    this.#fitLength();
    // Also if nobody sees it yet, because then it is on the graphics card already.
    if (this.#isShown) this.#appear();
    else this.#wake();
  }

  /** These stand out of the others until the next call. */
  lift(strips: readonly StripKey[]): void {
    this.#lifted = new Set(strips);
    this.#isGliding = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.#orderAloft();
    this.#wake();
  }

  /** All others are gray for now, but nothing moves. */
  pointOut(pointedOut: PointedOut | null): void {
    this.#pointedOut = pointedOut;
    this.#wake();
  }

  /** After the mode has changed between light and dark, too. */
  readColors(): void {
    const { backgroundColor, color } = getComputedStyle(this.#canvas);
    this.#accent = tame(rgbIn(color));
    const canvas = rgbIn(backgroundColor);
    const table = TABLES[canvas[1] < 0.2 ? 'dark' : 'light'];
    this.#table = shineOf(table);
    this.#renderer.setTable(table, canvas, () => this.#wake());
    this.#pictured = this.#renderer.hasPictures ? 1 : 0;
    if (this.#asked) this.#relight();
    this.#orderAloft();
    this.#wake();
  }

  zoomBy(factor: number): void {
    this.#camera.zoomBy(factor);
    this.#wake();
  }
  fit(): void {
    this.#camera.flyToFit();
    this.#wake();
  }
  turnBy(x: number, y: number): void {
    this.#camera.turnAroundMiddle();
    this.#camera.turnBy(x, y);
    this.#wake();
  }

  pictureSize(shows: PictureShows): { readonly width: number; readonly height: number } {
    return this.#camera.pictureWindow(shows, Math.max(0, ...this.#lifts));
  }

  async preview(shows: PictureShows, size: PictureSize): Promise<Blob | null> {
    await this.#rest(2000);
    return this.#compose(shows, size, ({ view, lens, width, height }) => {
      this.#renderer.setCamera(view, lens);
      return this.#renderer.pixels(width, height);
    });
  }

  async picture(
    shows: PictureShows,
    size: PictureSize,
    { signal, onProgress }: PictureWatch,
  ): Promise<Blob | null> {
    if (this.#renderer.isSlow) return this.preview(shows, size);
    // The picture of the table can be on its way for longer than the light.
    await this.#rest(10_000);
    let fine: FinePicture | null = null;
    try {
      fine = await this.#fine();
      const own = fine;
      let [passes, count] = [0, 0];
      const px = size.width * size.height;
      return await this.#compose(shows, size, async (part) => {
        passes ||= await own.passesFor(part, px, signal);
        const share = (part.width * part.height) / px / passes;
        return own.pixels(part, passes, signal, () => {
          count += share;
          onProgress(Math.min(1, count));
        });
      });
    } catch {
      return null;
    } finally {
      fine?.destroy();
    }
  }

  /** Puts a picture together from its parts. `draw` gives px from the lowest row up. null if the browser can't do it, or if `draw` throws. */
  async #compose(
    shows: PictureShows,
    size: PictureSize,
    draw: (part: FinePart) => Uint8Array | Promise<Uint8Array>,
  ): Promise<Blob | null> {
    const all = shapedAs(size, this.#camera.pictureWindow(shows, Math.max(0, ...this.#lifts)));
    const { width, height } = size;
    const picture = document.createElement('canvas');
    [picture.width, picture.height] = [width, height];
    const context = picture.getContext('2d');
    try {
      if (!context || !canHold(context)) return null;
      for (let top = 0; top < height; top += PART) {
        for (let from = 0; from < width; from += PART) {
          const own = { width: Math.min(PART, width - from), height: Math.min(PART, height - top) };
          const camera = this.#camera.pictureMatrices(shows, {
            left: all.left + (from / width) * all.width,
            top: all.top + (top / height) * all.height,
            width: (own.width / width) * all.width,
            height: (own.height / height) * all.height,
          });
          const values = await draw({ ...camera, ...own, offset: [from, height - top - own.height] });
          const part = context.createImageData(own.width, own.height);
          const row = own.width * 4;
          for (let y = 0; y < own.height; y++) {
            part.data.set(values.subarray((own.height - 1 - y) * row, (own.height - y) * row), y * row);
          }
          context.putImageData(part, from, top);
        }
      }
      return await new Promise<Blob | null>((resolve) => picture.toBlob(resolve, 'image/png'));
    } catch {
      return null;
    } finally {
      this.#wake();
    }
  }

  async #fine(): Promise<FinePicture> {
    const indirect = await new Promise<Float32Array<ArrayBuffer>>((resolve) => {
      this.#onIndirect = resolve;
      this.#order({ kind: 'indirect' });
    });
    const [corners, indices]: [number[], number[]] = [[], []];
    for (const { solid } of this.solids()) {
      const first = corners.length / 3;
      for (const corner of solid.corners) corners.push(...corner);
      // All faces have four corners.
      for (const [a = 0, b = 0, c = 0, d = 0] of solid.faces)
        indices.push(...[a, b, c, a, c, d].map((corner) => first + corner));
    }
    return this.#renderer.fine(indirect, {
      casters: { corners: Float32Array.from(corners), indices: Uint32Array.from(indices) },
      box: this.#box ?? { left: 0, right: 1, bottom: 0, top: 1 },
      top: this.#height + Math.max(0, ...this.#lifts),
      thickness: THICKNESS,
    });
  }

  solids(): readonly ShownSolid[] {
    const all = this.#paper ?? [];
    const shown = new Map(this.#view?.strips.map((strip) => [strip.key, strip]));
    const colorful = this.#colorful();
    const shape = { thickness: THICKNESS, slit: slitFor(all, THICKNESS), height: this.#height };
    const up = this.#liftNow();
    return all.map((strip) => {
      const { number = 0, color = null } = shown.get(strip.key) ?? {};
      const isGray = colorful.size > 0 && !colorful.has(strip.key);
      return {
        name: `${colorName(color)} ${number}`,
        material: isGray
          ? { name: 'Gray', color: GRAY }
          : color === null && colorful.size > 0
            ? { name: 'Highlight', color: this.#accent }
            : { name: colorName(color), color: tame(rgbOf(color ?? UNPAINTED)) },
        solid: solidOf(strip, { ...shape, lift: this.#lifted.has(strip.key) ? up : 0 }),
      };
    });
  }

  /** How far lifted strips are above the table in the end. If all are, nothing would be left to lift them out of. */
  #liftNow(): number {
    const box = this.#box;
    const isAll = this.#lifted.size === this.#paper?.length;
    return isAll || !box ? 0 : liftFor(this.#height, box.right - box.left);
  }

  /** Until light, table and strips are where they should be, but not for longer than this, in ms */
  async #rest(most: number): Promise<void> {
    for (let i = 0; i < most / 50 && !this.isResting; i++) await new Promise((next) => setTimeout(next, 50));
  }

  /** What the strips look like, without the gray of those that nothing is about */
  #colors(): readonly Rgb[] {
    const all = this.#paper ?? [];
    const colorful = this.#colorful();
    const { strips = [], as } = this.#pointedOut ?? {};
    const paint = this.#paintOf(all);
    return all.map(({ key }, i) => {
      const shown = as !== undefined && strips.includes(key) ? as : paint[i];
      if (shown) return rgbOf(shown);
      return colorful.has(key) ? this.#accent : rgbOf(UNPAINTED);
    });
  }
  /** What they are for each other's light. A color that someone only tries out isn't worth new light. */
  #colorsOf(all: readonly KeyedStrip[]): readonly Rgb[] {
    return this.#paintOf(all).map((paint) => rgbOf(paint ?? UNPAINTED));
  }
  #paintOf(all: readonly KeyedStrip[]): readonly (HexColor | null)[] {
    const colors = new Map(this.#view?.strips.map(({ key, color }) => [key, color]));
    return all.map(({ key }) => colors.get(key) ?? null);
  }

  /** Moves everything a bit toward where it should be, `passed` ms after the last time. Returns what isn't there yet. */
  #lift(isAtOnce: boolean, passed = FRAME): 'strips' | 'light' | null {
    const all = this.#paper ?? [];
    const lifted = this.#lifted;
    const height = this.#height;
    const up = this.#liftNow();
    const colorful = this.#colorful();
    const others = colorful.size === 0 ? 0 : 1;
    const colors = this.#colors();
    // The shade on the table has them, too.
    if (String(colors) !== this.#seenColors) this.#renderer.restartShadows();
    this.#seenColors = String(colors);
    let moving: 'strips' | 'light' | null = null;
    // By the clock, because a frame in which shade is drawn can take a phone 0.1 s. But one that takes long doesn't make strips jump.
    const within = (ms: number) => (from: number, to: number, end: number) =>
      isAtOnce || Math.abs(to - from) < end ? to : from + (to - from) * (1 - 0.8 ** (ms / FRAME));
    const [glide, fade] = [within(this.#renderer.isSlow ? passed : Math.min(STRIDE, passed)), within(passed)];
    all.forEach(({ key }, i) => {
      const [lift, aside] = [this.#lifts[i] ?? 0, this.#asides[i] ?? 0];
      const target = lifted.has(key) ? up : 0;
      const [nextLift, nextAside] = [
        this.#isGliding ? glide(lift, target, height * 0.004) : target,
        glide(aside, colorful.has(key) ? 0 : others, 0.01),
      ];
      if (nextLift !== lift || nextAside !== aside) {
        this.#renderer.restartShadows();
        moving = 'strips';
      }
      this.#lifts[i] = nextLift;
      this.#asides[i] = nextAside;
      this.#renderer.setStrip(i, colors[i] ?? [1, 1, 1], nextLift, nextAside);
    });
    const [lit, shade] = [
      fade(this.#lit, this.#hasLight ? 1 : 0, 0.02),
      fade(this.#shade, this.#hasLight && this.#renderer.isSettled ? 1 : this.#shade, 0.02),
    ];
    if (lit !== this.#lit || shade !== this.#shade) moving ??= 'light';
    [this.#lit, this.#shade] = [lit, shade];
    const aloft = this.#aloft;
    // Another one can only take its place while nobody sees it, unless it is for the same strips.
    if (aloft.next && (aloft.risen === 0 || aloft.next.key === aloft.there)) {
      if (aloft.next.key === aloft.wanted) {
        this.#renderer.setAloft(aloft.next.light);
        aloft.there = aloft.next.key;
      }
      aloft.next = null;
    }
    const risen = fade(aloft.risen, aloft.wanted && aloft.wanted === aloft.there ? 1 : 0, 0.02);
    if (risen !== aloft.risen || aloft.next) moving ??= 'light';
    if (risen !== aloft.risen) this.#renderer.restartShadows();
    aloft.risen = risen;
    this.#renderer.setShine(lit, risen, shade);
    const pictured = fade(this.#pictured, this.#renderer.hasPictures ? 1 : 0, 0.02);
    if (pictured !== this.#pictured) moving ??= 'light';
    this.#pictured = pictured;
    this.#renderer.setPictured(pictured);
    return moving;
  }

  /** Which strips keep their colors while all others are gray. None if all do. What is lifted does, unless a part of it is pointed out. */
  #colorful(): ReadonlySet<StripKey> {
    const pointed = this.#pointedOut?.strips ?? [];
    const isWithin = pointed.length > 0 && pointed.every((key) => this.#lifted.has(key));
    return isWithin ? new Set(pointed) : new Set([...this.#lifted, ...pointed]);
  }

  /** Before the browser paints, so that nobody sees an empty canvas. */
  #drawNow(): void {
    cancelAnimationFrame(this.#frame);
    this.#draw(performance.now());
  }

  #wake(): void {
    // Without a graphics card, Strips would be slow for as long as this is drawn where nobody sees it.
    if (this.#frame || (!this.#isShown && this.#renderer.isSlow)) return;
    this.#frame = requestAnimationFrame((now) => this.#draw(now));
  }

  #draw(now: number): void {
    this.#frame = 0;
    if (!this.#paper) return;
    const passed = this.#before ? Math.max(1, now - this.#before) : FRAME;
    if (this.#wasFull && this.#before) this.#load += (passed - this.#load) / 2;
    const isFlying = this.#camera.step(now, this.#renderer.isSlow);
    // Nobody has to see how it gets there while it is hidden.
    const moving = this.#lift(!this.#isVisible, passed);
    // Where the shade makes frames late, most of it waits for what moves, and has half of a frame until then.
    const isGoing = isFlying || moving === 'strips' || this.#pointers.size > 0;
    const isLate = isGoing && this.#load > FRAME * 1.5;
    // Or people would see that round first, with the strips on their way, and only then the right one.
    if (this.#isHalfway && moving !== 'strips') this.#renderer.dropShadows();
    this.#isHalfway = isLate && moving === 'strips';
    // Once the shade is settled, it takes another frame to show it.
    const isShading = this.#hasLight && !this.#renderer.isSettled;
    const { view, lens } = this.#camera.matrices;
    this.#renderer.setCamera(view, lens);
    this.#wasFull = isShading && !isLate;
    this.#renderer.render(this.#hasLight ? (isLate ? FRAME / 2 / this.#load : 1) : 0);
    const isMoving = isFlying || moving !== null || isShading;
    this.#before = isMoving ? now : 0;
    if (isMoving) this.#wake();
    if (!this.#takeoff) return;
    // One frame at a time, or all of the work would pile up at the end and stop everything else on the page.
    this.#renderer.waitForCard();
    if (!this.#isReady) return;
    // Now the table can have its shade, which would only come in during the flight otherwise.
    this.#lift(true);
    this.#appearNow();
  }

  #resize(): void {
    const { clientWidth, clientHeight } = this.#canvas;
    this.#renderer.setSize(clientWidth, clientHeight);
    this.#camera.setSize(clientWidth, clientHeight);
    // At once, because the canvas is empty after a new size.
    if (this.#paper) this.#drawNow();
  }

  #listen(onBroken: () => void): void {
    const canvas = this.#canvas;
    const { signal } = this.#listening;
    // The flat view behind it would move, too.
    for (const type of [
      'pointerdown',
      'pointermove',
      'mousedown',
      'touchstart',
      'wheel',
      'dblclick',
    ] as const) {
      canvas.addEventListener(type, (event) => event.stopPropagation(), { signal, passive: true });
    }
    canvas.addEventListener('contextmenu', (event) => event.preventDefault(), { signal });
    // A browser can take the graphics card away and give it back, for example when a computer has slept. The shade was only there.
    canvas.addEventListener(
      'webglcontextlost',
      () => {
        this.#lost = window.setTimeout(onBroken, GIVEN_BACK);
      },
      { signal },
    );
    canvas.addEventListener(
      'webglcontextrestored',
      () => {
        clearTimeout(this.#lost);
        this.#renderer.finishShadows();
        this.#wake();
      },
      { signal },
    );
    canvas.addEventListener(
      'pointerdown',
      (event) => {
        canvas.setPointerCapture(event.pointerId);
        this.#pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        this.#camera.turnAroundMiddle();
      },
      { signal },
    );
    canvas.addEventListener('pointermove', (event) => this.#move(event), { signal });
    for (const type of ['pointerup', 'pointercancel'] as const) {
      canvas.addEventListener(type, ({ pointerId }) => this.#pointers.delete(pointerId), { signal });
    }
    canvas.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        // As far as the flat view zooms with the same turn
        const unit = event.deltaMode === 1 ? 0.05 : event.deltaMode ? 1 : 0.002;
        const { left: x, top: y, width, height } = canvas.getBoundingClientRect();
        this.#camera.zoomBy(
          2 ** (-event.deltaY * unit * (event.ctrlKey ? 10 : 1)),
          event.clientX - x - width / 2,
          event.clientY - y - height / 2,
        );
        this.#wake();
      },
      { signal, passive: false },
    );
  }

  /** One finger or the mouse turns it. Two fingers, or the right button, move it, and two fingers zoom. */
  #move(event: PointerEvent): void {
    const pointer = this.#pointers.get(event.pointerId);
    if (!pointer) return;
    const [x, y] = [event.clientX - pointer.x, event.clientY - pointer.y];
    const others = [...this.#pointers].filter(([id]) => id !== event.pointerId).map(([, one]) => one);
    const [other] = others;
    if (other) {
      const before = Math.hypot(pointer.x - other.x, pointer.y - other.y);
      const now = Math.hypot(event.clientX - other.x, event.clientY - other.y);
      const { left: from, top, width, height } = this.#canvas.getBoundingClientRect();
      const middle = {
        x: (event.clientX + other.x) / 2 - from - width / 2,
        y: (event.clientY + other.y) / 2 - top - height / 2,
      };
      // Each of the two fingers moves the middle between them by half.
      this.#camera.moveBy(x / 2, y / 2);
      if (before > 0) this.#camera.zoomBy(now / before, middle.x, middle.y);
    } else if (event.buttons & 6) this.#camera.moveBy(x, y);
    else this.#camera.turnBy(x, y);
    Object.assign(pointer, { x: event.clientX, y: event.clientY });
    this.#wake();
  }
}
