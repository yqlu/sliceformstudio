import type { Locator, Page } from '@playwright/test';
import { devTools } from './devTools.ts';

/** px in the window. */
export interface Place {
  readonly x: number;
  readonly y: number;
}

export interface TileOnScreen {
  readonly middle: Place;
  /** As in the core: edge i runs from vertex i to vertex i + 1. */
  readonly vertices: readonly Place[];
  /** The middle of each edge. */
  readonly edges: readonly Place[];
}

interface DragOptions {
  /** How many moves it takes. */
  readonly steps?: number;
  /** Called before letting go. */
  readonly meanwhile?: () => Promise<void>;
}

/**
 * The editor as someone at the screen has it. Where things are is read from the drawing itself, so the app needs nothing
 * that is only for tests.
 */
export class EditorPage {
  readonly page: Page;
  readonly canvas: Locator;
  readonly palette: Locator;
  /** The last thing that the editor said. */
  readonly notice: Locator;
  /** What the browser complained about. The test fails if there is something in it at the end. */
  readonly complaints: string[] = [];
  /** For tests in which files are missing on purpose. The browser complains about each one, sooner or later. */
  mayMissFiles = false;

  constructor(page: Page) {
    this.page = page;
    this.canvas = page.getByRole('region', { name: 'Canvas' });
    this.palette = page.getByRole('region', { name: 'Tiles' });
    this.notice = page.getByRole('region', { name: 'Notifications' });
    const complain = (text: string) => {
      // Chromium means its own screenshots, on a computer whose graphics card it doesn't use.
      if (text.includes('GPU stall due to ReadPixels')) return;
      // Chromium says the first, and Firefox the others.
      const isMissingFile =
        /^(Failed to load resource|(Error: )?Loading module from .* was blocked|downloadable font: download failed)/.test(
          text,
        );
      if (!this.mayMissFiles || !isMissingFile) this.complaints.push(text);
    };
    page.on('pageerror', (error) => complain(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') complain(message.text());
    });
  }

  /** Without a design, unless `name` is that of one in the gallery. */
  async open(name?: string): Promise<void> {
    await this.page.goto(name === undefined ? 'app.html' : `app.html?template=${encodeURIComponent(name)}`);
    await this.canvas.waitFor();
    if (name !== undefined) await this.page.getByRole('status').waitFor({ state: 'detached' });
  }

  /** Opens a design that isn't in the gallery, from the text of its file. */
  async openText(text: string, name = 'test_design'): Promise<void> {
    await this.page.route(`**/slfm_files/gallery/${name}.slfm`, (route) => route.fulfill({ body: text }));
    await this.open(name);
  }

  /** The tiles of each group, from the one at the bottom to the one on top. */
  async groups(): Promise<readonly (readonly TileOnScreen[])[]> {
    const layers = await this.canvas.locator('path[id^="tiles-"]').evaluateAll((paths) =>
      paths.map((path) => {
        if (!(path instanceof SVGPathElement)) throw new Error('Not a path');
        const toWindow = path.getScreenCTM();
        if (!toWindow) throw new Error('Not in the drawing');
        // The outline of each tile is a closed part of its own, in the order of the group.
        const outlines = (path.getAttribute('d') ?? '').split('Z').filter(Boolean);
        const tiles = outlines.map((outline) =>
          [...outline.matchAll(/[ML](\S+?) ([^ML]+)/g)].map(([, x, y]) => {
            const place = new DOMPoint(Number(x), Number(y)).matrixTransform(toWindow);
            return { x: place.x, y: place.y };
          }),
        );
        return { group: path.closest('[data-group]')?.getAttribute('data-group') ?? '', tiles };
      }),
    );
    // A group has more than one layer if some of its tiles overlap.
    const names = [...new Set(layers.map(({ group }) => group))];
    return names.map((name) =>
      layers.filter(({ group }) => group === name).flatMap(({ tiles }) => tiles.map(tileFrom)),
    );
  }

  /** The strands of each tile where the screen has them, from corner to corner. In the order of all tiles in `groups`. */
  async strands(): Promise<readonly (readonly (readonly Place[])[])[]> {
    return this.canvas.locator('[data-group] > .stroke-strand > *').evaluateAll((drawings) =>
      drawings.map((drawing) => {
        // Tiles share the strands of their definition.
        const shared = drawing.getAttribute('href');
        const path = shared ? document.querySelector(shared) : drawing;
        const toWindow = drawing instanceof SVGGraphicsElement && drawing.getScreenCTM();
        if (!path || !toWindow) throw new Error('Not in the drawing');
        const strands = (path.getAttribute('d') ?? '').split('M').filter(Boolean);
        return strands.map((strand) =>
          strand.split('L').map((corner) => {
            const [x, y] = corner.split(' ').map(Number);
            const place = new DOMPoint(x, y).matrixTransform(toWindow);
            return { x: place.x, y: place.y };
          }),
        );
      }),
    );
  }

  /** The path of the strands of each tile, as it is written down, in the order of all tiles in `groups`. */
  async strandPaths(): Promise<readonly { readonly sides: number; readonly path: string }[]> {
    const paths = await this.canvas
      .locator('[data-group] > .stroke-strand > use')
      .evaluateAll((uses) =>
        uses.map((use) => document.querySelector(use.getAttribute('href') ?? '')?.getAttribute('d') ?? ''),
      );
    const tiles = (await this.groups()).flat();
    return tiles.map(({ vertices }, i) => ({ sides: vertices.length, path: paths[i] ?? '' }));
  }

  async tile(group: number, tile = 0): Promise<TileOnScreen> {
    const found = (await this.groups())[group]?.[tile];
    if (!found) throw new Error(`There is no tile ${tile} in group ${group}`);
    return found;
  }

  /** The lowest tile with this many sides. What was moved comes to the front, so its place in the order changes. */
  async tileWith(sides: number): Promise<TileOnScreen> {
    const found = (await this.groups()).flat().find(({ vertices }) => vertices.length === sides);
    if (!found) throw new Error(`There is no tile with ${sides} sides`);
    return found;
  }

  /** Around all tiles. */
  async bounds() {
    const corners = (await this.groups()).flat().flatMap(({ vertices }) => vertices);
    const [xs, ys] = [corners.map(({ x }) => x), corners.map(({ y }) => y)];
    const [left, right] = [Math.min(...xs), Math.max(...xs)];
    const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
    return { left, right, top, bottom, middle: { x: (left + right) / 2, y: (top + bottom) / 2 } };
  }

  async canvasBox() {
    const box = await this.canvas.boundingBox();
    if (!box) throw new Error('There is no canvas');
    return { ...box, middle: { x: box.x + box.width / 2, y: box.y + box.height / 2 } };
  }

  /** With the mouse, in many small moves as a hand would do it. */
  async drag(from: Place, to: Place, { steps = 12, meanwhile }: DragOptions = {}): Promise<void> {
    const { mouse } = this.page;
    await mouse.move(from.x, from.y);
    await mouse.down();
    await mouse.move(to.x, to.y, { steps });
    await meanwhile?.();
    await mouse.up();
  }

  /** Puts fingers down, moves each one in a straight line, and lifts them. The page needs `hasTouch`. */
  async touch(fingers: readonly { readonly from: Place; readonly to: Place }[], steps = 10): Promise<void> {
    const client = await devTools(this.page);
    const at = (step: number) =>
      fingers.map(({ from, to }, id) => ({
        id,
        x: from.x + ((to.x - from.x) * step) / steps,
        y: from.y + ((to.y - from.y) * step) / steps,
      }));
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
    for (let step = 1; step <= steps; step++) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(step) });
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await client.detach();
  }

  /** In percent, as the zoom bar has it. */
  async zoom(): Promise<number> {
    return Number.parseInt((await this.zoomButton.textContent()) ?? '', 10);
  }
  get zoomButton(): Locator {
    return this.page.getByRole('button', { name: /% *\. Zoom to 100%/ });
  }

  /** Opens the motif of a tile. `tile` is its place in the palette. */
  pencil(tile: number): Locator {
    return this.palette.getByRole('button', { name: /^Edit the motif of the / }).nth(tile);
  }
  button(name: string): Locator {
    return this.page.getByRole('button', { name, exact: true });
  }
}

const between = (a: Place, b: Place): Place => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export function tileFrom(vertices: readonly Place[]): TileOnScreen {
  const sum = vertices.reduce((total, { x, y }) => ({ x: total.x + x, y: total.y + y }), { x: 0, y: 0 });
  return {
    vertices,
    middle: { x: sum.x / vertices.length, y: sum.y / vertices.length },
    edges: vertices.map((vertex, i) => between(vertex, vertices[(i + 1) % vertices.length] ?? vertex)),
  };
}
