import type { HexColor } from '../../../core/brand.ts';
import { EDGE_UNIT } from '../../../core/geometry/numeric.ts';
import { type Lamp, PaperLight, type Rgb } from '../../../core/paper/paperLight.ts';
import { type PaperBox, PaperModel } from '../../../core/paper/paperModel.ts';
import { type PaperStrip, paperHeight, paperOf } from '../../../core/paper/paperStrips.ts';
import { liftFor } from '../../../core/paper/shape.ts';
import type { ShownPaper } from '../../tracing/shownPaper.ts';
import { type StripKey, type StripView, stripKey } from '../../tracing/stripView.ts';
import { UNPAINTED } from '../../tracing/swatches.ts';
import type { Viewport } from '../Viewport.ts';
import { PaperCamera } from './PaperCamera.ts';
import { PaperRenderer } from './PaperRenderer.ts';
import { shineOf, TABLES } from './table.ts';

/**
 * Straight behind the design as the camera first sees it, and about as high. So its gleam on the table is around the design, and what is
 * symmetric has symmetric shade.
 */
const LAMP: Lamp = { around: Math.PI / 2, up: 0.95, share: 0.45 };
/** px of the design. That is 0.15 mm if a piece is cut with the usual settings, like strong paper. */
const THICKNESS = 0.42;

/** ms after the last step of a slider that the graphics card can follow by itself, until the paper or its light is made anew */
const PAUSE = 120;
/** ms. The light keeps the page busy for some tenths of a second, so what was there without it is drawn before. */
const NEXT_FRAME = 30;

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

/** Whether a design makes the same paper as before. Its colors and the height only change the light. */
const isSamePaper = (one: StripView, other: StripView): boolean =>
  one.traced === other.traced && one.design.groups === other.design.groups;

/** Whether only the ends of the strips are longer or shorter. From 0 or to 0, they aren't there on one side. */
function isOnlyLonger({ design: one }: StripView, { design: other }: StripView): boolean {
  const isSame = one.palette === other.palette && one.groups === other.groups && one.links === other.links;
  return isSame && one.settings.extension > 0 && other.settings.extension > 0;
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
  #view: StripView | null = null;
  /** The strips that can be seen, and the design that they are of */
  #paper: readonly KeyedStrip[] | null = null;
  #seen: StripView | null = null;
  #light: PaperLight | null = null;
  #timer = 0;
  #lightTimer = 0;
  /** Of the paper, in px of the design */
  #height = 1;
  #hasLight = false;
  /** What is left to do for the light */
  readonly #missing = { light: false, aloft: false };
  #lit = 0;
  /** The light for lifted strips: which one is wanted, which one the graphics card has, one that waits for that to be out of sight, and how much of it can be seen */
  #aloft = {
    wanted: '',
    there: '',
    next: null as { readonly key: string; readonly light: Float32Array } | null,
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
  #lifted: ReadonlySet<StripKey> = new Set();
  /** Whether strips take time to get to their height */
  #isGliding = true;
  #pointedOut: PointedOut | null = null;
  /** Not Float32Array: a height that is rounded never gets to where it should be, and the canvas is drawn forever. */
  #lifts = new Float64Array(0);
  #asides = new Float64Array(0);
  #isShown = false;
  #frame = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.#canvas = canvas;
    this.#renderer = new PaperRenderer(canvas);
    this.#renderer.setAside(rgbOf(UNPAINTED));
    this.#resizing = new ResizeObserver(() => this.#resize());
    this.#resizing.observe(canvas);
    this.#listen();
    this.#resize();
  }

  destroy(): void {
    clearTimeout(this.#timer);
    clearTimeout(this.#lightTimer);
    cancelAnimationFrame(this.#frame);
    this.#resizing.disconnect();
    this.#listening.abort();
    this.#renderer.destroy();
  }

  /** Makes only what is missing: with other colors, that is the light, and with another strip width nothing. */
  #take(view: StripView): void {
    const colorsBefore = this.#colorsOf(this.#paper ?? []);
    this.#view = view;
    const height = paperHeight(view.design.settings);
    const isNewHeight = height !== this.#height;
    this.#height = height;
    if (isNewHeight) this.#fitHeight();
    if (!this.#seen || !this.#paper || !isSamePaper(this.#seen, view)) {
      clearTimeout(this.#timer);
      if (this.#isVisible && this.#seen && isOnlyLonger(this.#seen, view)) {
        this.#fitLength();
        this.#timer = window.setTimeout(() => this.#build(view), PAUSE);
      } else this.#build(view);
    } else if (isNewHeight || String(colorsBefore) !== String(this.#colorsOf(this.#paper))) this.#relight();
    this.#findAloft();
  }

  /** Puts paper on the table, in the place of what was there. Its light comes later. */
  #build(view: StripView): void {
    const paper = paperOf(view.design, view.traced).map((strip) => ({ ...strip, key: stripKey(strip.ref) }));
    const model = new PaperModel(paper, THICKNESS, view.design.settings.extension * EDGE_UNIT);
    this.#light = new PaperLight(model);
    this.#light.glance(LAMP, this.#table);
    const before = new Map(this.#paper?.map(({ key }, i) => [key, i]));
    const kept = (values: Float64Array) =>
      Float64Array.from(paper, ({ key }) => values[before.get(key) ?? -1] ?? 0);
    [this.#lifts, this.#asides] = [kept(this.#lifts), kept(this.#asides)];
    [this.#paper, this.#seen, this.#box] = [paper, view, model.mesh.box];
    [this.#hasLight, this.#lit] = [false, 0];
    this.#renderer.setMesh(model.mesh, this.#light.free);
    Object.assign(this.#aloft, { wanted: '', there: '', risen: 0, next: null });
    this.#fitHeight();
    this.#fitLength();
    this.#missing.light = true;
    this.#shineSoon(NEXT_FRAME);
    this.#findAloft();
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

  show(view: StripView, flat: Viewport | null): void {
    this.#isShown = true;
    this.#flat = flat;
    this.#take(view);
    if (!this.#isVisible) this.#appear();
  }

  /** It is still there, so that coming back takes no time. */
  hide(): void {
    this.#isShown = false;
    this.#canvas.style.visibility = 'hidden';
    this.#pointers.clear();
    this.#wake();
  }

  get #isVisible(): boolean {
    return this.#isShown && this.#paper !== null && this.#canvas.style.visibility === '';
  }

  #appear(): void {
    this.#lift(true);
    this.#canvas.style.visibility = '';
    if (!hasFlown) {
      hasFlown = true;
      if (this.#flat) this.#camera.startAsFlat(this.#flat.view);
      this.#camera.flyToFit();
    }
    this.#drawNow();
  }

  /** Once a slider rests. Until then, light from a moment ago is better than none. */
  #relight(): void {
    this.#missing.light = true;
    // If nothing is lifted, nobody makes that one anew.
    if (this.#aloft.wanted) this.#missing.aloft = true;
    else this.#aloft.there = '';
    this.#shineSoon(PAUSE);
  }

  /** Lifted strips have other light, and leave more to the others. Another one is only made for others, or if it isn't there any more. */
  #findAloft(): void {
    const paper = this.#paper ?? [];
    const strips = paper.flatMap(({ key }, i) => (this.#lifted.has(key) ? [i] : []));
    const isSome = strips.length > 0 && strips.length < paper.length;
    const paint = this.#paintOf(paper);
    const unpainted = strips.filter((i) => !paint[i]);
    const key = isSome ? `${strips}, ${unpainted} in ${this.#accent}` : '';
    if (key === this.#aloft.wanted) return;
    this.#aloft.wanted = key;
    this.#missing.aloft = isSome && key !== this.#aloft.there;
    if (this.#missing.aloft) this.#shineSoon(NEXT_FRAME);
  }

  #shineSoon(pause: number): void {
    clearTimeout(this.#lightTimer);
    this.#lightTimer = window.setTimeout(() => this.#shine(), pause);
  }

  /** One part at a time, so that a frame is drawn in between: the light in the paper, and then that for lifted strips. */
  #shine(): void {
    const [light, paper, missing] = [this.#light, this.#paper, this.#missing];
    if (!light || !paper) return;
    const colors = this.#colorsOf(paper).map(tame);
    const shine = { height: this.#height, lamp: LAMP, colors, table: this.#table };
    if (missing.light) {
      missing.light = false;
      light.glance(LAMP, this.#table);
      light.shine(shine);
      this.#renderer.setLight(light.light, light.free);
      this.#hasLight = true;
    } else if (missing.aloft) {
      missing.aloft = false;
      const paint = this.#paintOf(paper);
      const isUp = (i: number) => this.#lifted.has(paper[i]?.key ?? '');
      // Those without paint have a color only while they are lifted.
      const shown = colors.map((color, i) => (isUp(i) && !paint[i] ? this.#accent : color));
      const up = new Set(paper.flatMap((_, i) => (isUp(i) ? [i] : [])));
      const aloft = light.shineAloft({ ...shine, colors: shown }, up, GRAY);
      this.#aloft.next = { key: this.#aloft.wanted, light: aloft };
    }
    if (missing.light || missing.aloft) this.#shineSoon(NEXT_FRAME);
    this.#wake();
  }

  /** These stand out of the others until the next call. */
  lift(strips: readonly StripKey[]): void {
    this.#lifted = new Set(strips);
    this.#isGliding = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.#findAloft();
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
    if (this.#paper) this.#relight();
    this.#findAloft();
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

  /** How far lifted strips are above the table in the end. If all are, nothing would be left to lift them out of. */
  #liftNow(): number {
    const box = this.#box;
    const isAll = this.#lifted.size === this.#paper?.length;
    return isAll || !box ? 0 : liftFor(this.#height, box.right - box.left);
  }

  /** What the strips look like, without the gray of those that nothing is about */
  #colors(): readonly Rgb[] {
    const all = this.#paper ?? [];
    const colorful = this.#colorful();
    return this.#paintOf(all).map((paint, i) => {
      if (paint) return rgbOf(paint);
      return colorful.has(all[i]?.key ?? '') ? this.#accent : rgbOf(UNPAINTED);
    });
  }
  /** What they are for each other's light */
  #colorsOf(all: readonly KeyedStrip[]): readonly Rgb[] {
    return this.#paintOf(all).map((paint) => rgbOf(paint ?? UNPAINTED));
  }
  #paintOf(all: readonly KeyedStrip[]): readonly (HexColor | null)[] {
    const colors = new Map(this.#view?.strips.map(({ key, color }) => [key, color]));
    const { strips = [], as } = this.#pointedOut ?? {};
    return all.map(({ key }) => (as !== undefined && strips.includes(key) ? as : (colors.get(key) ?? null)));
  }

  /** Moves everything a bit toward where it should be. Returns whether something isn't there yet. */
  #lift(isAtOnce: boolean): boolean {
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
    let isMoving = false;
    const close = (from: number, to: number, end: number) =>
      isAtOnce || Math.abs(to - from) < end ? to : from + (to - from) * 0.2;
    all.forEach(({ key }, i) => {
      const [lift, aside] = [this.#lifts[i] ?? 0, this.#asides[i] ?? 0];
      const target = lifted.has(key) ? up : 0;
      const [nextLift, nextAside] = [
        this.#isGliding ? close(lift, target, height * 0.004) : target,
        close(aside, colorful.has(key) ? 0 : others, 0.01),
      ];
      if (nextLift !== lift || nextAside !== aside) {
        this.#renderer.restartShadows();
        isMoving = true;
      }
      this.#lifts[i] = nextLift;
      this.#asides[i] = nextAside;
      this.#renderer.setStrip(i, colors[i] ?? [1, 1, 1], nextLift, nextAside);
    });
    const [lit, shade] = [
      close(this.#lit, this.#hasLight ? 1 : 0, 0.02),
      close(this.#shade, this.#hasLight && this.#renderer.isSettled ? 1 : this.#shade, 0.02),
    ];
    if (lit !== this.#lit || shade !== this.#shade) isMoving = true;
    // What the paper gives back to the table follows its light.
    if (lit !== this.#lit) this.#renderer.restartShadows();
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
    const risen = close(aloft.risen, aloft.wanted && aloft.wanted === aloft.there ? 1 : 0, 0.02);
    if (risen !== aloft.risen || aloft.next) isMoving = true;
    if (risen !== aloft.risen) this.#renderer.restartShadows();
    aloft.risen = risen;
    this.#renderer.setShine(lit, risen, shade);
    const pictured = close(this.#pictured, this.#renderer.hasPictures ? 1 : 0, 0.02);
    if (pictured !== this.#pictured) isMoving = true;
    this.#pictured = pictured;
    this.#renderer.setPictured(pictured);
    return isMoving;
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
    if (this.#frame) return;
    this.#frame = requestAnimationFrame((now) => this.#draw(now));
  }

  #draw(now: number): void {
    this.#frame = 0;
    if (!this.#paper) return;
    const isFlying = this.#camera.step(now);
    // Nobody has to see how it gets there while it is hidden.
    const isLifting = this.#lift(!this.#isVisible);
    // Once the shade is settled, it takes another frame to show it.
    const isShading = !this.#renderer.isSettled;
    const { view, lens } = this.#camera.matrices;
    this.#renderer.setCamera(view, lens);
    this.#renderer.render();
    if (isFlying || isLifting || isShading) this.#wake();
  }

  #resize(): void {
    const { clientWidth, clientHeight } = this.#canvas;
    this.#renderer.setSize(clientWidth, clientHeight);
    this.#camera.setSize(clientWidth, clientHeight);
    // At once, because the canvas is empty after a new size.
    if (this.#paper) this.#drawNow();
  }

  #listen(): void {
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
      'webglcontextrestored',
      () => {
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
