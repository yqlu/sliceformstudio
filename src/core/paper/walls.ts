import { BORDER } from '../tolerances.ts';
import type { Panel } from './paperModel.ts';

/** Finds the next wall in a direction, with a grid. */
export class Walls {
  readonly #cell: number;
  readonly #left: number;
  readonly #bottom: number;
  readonly #across: number;
  readonly #up: number;
  readonly #starts: Int32Array;
  readonly #inside: Int32Array;
  readonly #x: Float64Array;
  readonly #y: Float64Array;
  readonly #dx: Float64Array;
  readonly #dy: Float64Array;
  readonly #length: Float64Array;
  readonly #reach: number;
  /** Of the last wall that was found: how far away, and where along the wall */
  far = 0;
  along = 0;
  /** Of all that `above` has found */
  readonly farther: number[] = [];
  readonly panels: number[] = [];
  /** The last search that has seen a panel, which can be in several cells */
  readonly #seenIn: Int32Array;
  #search = 0;
  #near: { readonly of: Uint8Array; readonly reach: number; readonly cells: Uint8Array } | null = null;

  constructor(panels: readonly Panel[], reach: number) {
    this.#reach = reach;
    this.#seenIn = new Int32Array(panels.length);
    this.#x = Float64Array.from(panels, ({ x1 }) => x1);
    this.#y = Float64Array.from(panels, ({ y1 }) => y1);
    this.#dx = Float64Array.from(panels, ({ dx }) => dx);
    this.#dy = Float64Array.from(panels, ({ dy }) => dy);
    this.#length = Float64Array.from(panels, ({ length }) => length);
    let [left, right, bottom, top] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const { x1, y1, dx, dy, length } of panels) {
      const [x2, y2] = [x1 + dx * length, y1 + dy * length];
      [left, right] = [Math.min(left, x1, x2), Math.max(right, x1, x2)];
      [bottom, top] = [Math.min(bottom, y1, y2), Math.max(top, y1, y2)];
    }
    // Not so small that a design with one huge tile needs millions of them
    this.#cell = Math.max(10, Math.max(right - left, top - bottom) / 600);
    this.#left = left - 1;
    this.#bottom = bottom - 1;
    this.#across = Math.ceil((right - left + 2) / this.#cell) || 1;
    this.#up = Math.ceil((top - bottom + 2) / this.#cell) || 1;
    const cells: number[][] = Array.from({ length: this.#across * this.#up }, () => []);
    panels.forEach(({ x1, y1, dx, dy, length }, i) => {
      const steps = Math.ceil(length / (this.#cell / 4));
      let last = -1;
      const seen = new Set<number>();
      for (let k = 0; k <= steps; k++) {
        const [x, y] = [x1 + (dx * length * k) / steps, y1 + (dy * length * k) / steps];
        // Its neighbors too where it is close to their border, so that none is missed between two steps
        for (const [ox, oy] of NEARBY) {
          const c = Math.floor((x + ox * this.#cell * 0.15 - this.#left) / this.#cell);
          const r = Math.floor((y + oy * this.#cell * 0.15 - this.#bottom) / this.#cell);
          if (c < 0 || r < 0 || c >= this.#across || r >= this.#up) continue;
          const cell = r * this.#across + c;
          if (cell === last || seen.has(cell)) continue;
          seen.add(cell);
          cells[cell]?.push(i);
          last = cell;
        }
      }
    });
    this.#starts = new Int32Array(cells.length + 1);
    cells.forEach((cell, i) => {
      this.#starts[i + 1] = (this.#starts[i] ?? 0) + cell.length;
    });
    this.#inside = Int32Array.from(cells.flat());
  }

  /** Returns its panel, or −1 if there is none within reach. With `kinds`, only panels of this kind count. */
  next(x: number, y: number, dx: number, dy: number, own: number, kinds?: Uint8Array, kind = 0): number {
    const cell = this.#cell;
    let c = Math.floor((x - this.#left) / cell);
    let r = Math.floor((y - this.#bottom) / cell);
    const [stepX, stepY] = [dx > 0 ? 1 : -1, dy > 0 ? 1 : -1];
    const [perX, perY] = [Math.abs(cell / dx), Math.abs(cell / dy)];
    let nextX = Math.abs((this.#left + (c + (dx > 0 ? 1 : 0)) * cell - x) / dx);
    let nextY = Math.abs((this.#bottom + (r + (dy > 0 ? 1 : 0)) * cell - y) / dy);
    let [best, panel] = [this.#reach, -1];
    for (;;) {
      if (c < 0 || r < 0 || c >= this.#across || r >= this.#up) break;
      const i = r * this.#across + c;
      const end = this.#starts[i + 1] ?? 0;
      for (let k = this.#starts[i] ?? 0; k < end; k++) {
        const p = this.#inside[k] ?? 0;
        if (p === own || (kinds && kinds[p] !== kind)) continue;
        const [ex, ey] = [this.#dx[p] ?? 0, this.#dy[p] ?? 0];
        const turned = dx * ey - dy * ex;
        if (Math.abs(turned) < BORDER.nothing) continue;
        const [ox, oy] = [(this.#x[p] ?? 0) - x, (this.#y[p] ?? 0) - y];
        const far = (ox * ey - oy * ex) / turned;
        if (far <= 0 || far >= best) continue;
        const along = (ox * dy - oy * dx) / turned;
        if (along < 0 || along > (this.#length[p] ?? 0)) continue;
        best = far;
        panel = p;
        this.along = along;
      }
      const leaves = Math.min(nextX, nextY);
      if (best <= leaves || leaves > this.#reach) break;
      if (nextX < nextY) {
        nextX += perX;
        c += stepX;
      } else {
        nextY += perY;
        r += stepY;
      }
    }
    // So near that it counts as touching
    this.far = panel < 0 ? 1e6 : Math.max(0.05, best);
    return panel;
  }

  /** Finds the cells that are at most `reach` px away from a panel that is marked. Everywhere else, `above` finds nothing. */
  mark(marked: Uint8Array, reach: number): void {
    const cells = new Uint8Array(this.#across * this.#up);
    const around = Math.ceil(reach / this.#cell) + 1;
    const rows = new Uint8Array(cells.length);
    for (let i = 0; i < cells.length; i++) {
      for (let k = this.#starts[i] ?? 0; k < (this.#starts[i + 1] ?? 0); k++) {
        if (marked[this.#inside[k] ?? 0]) cells[i] = 2;
      }
    }
    for (let i = 0; i < cells.length; i++) {
      if (cells[i] !== 2) continue;
      const c = i % this.#across;
      rows.fill(1, i - Math.min(c, around), i + Math.min(this.#across - 1 - c, around) + 1);
    }
    for (let i = 0; i < cells.length; i++) {
      if (!rows[i]) continue;
      const [c, r] = [i % this.#across, Math.floor(i / this.#across)];
      for (let up = Math.max(0, r - around); up <= Math.min(this.#up - 1, r + around); up++) {
        const cell = up * this.#across + c;
        if (!cells[cell]) cells[cell] = 1;
      }
    }
    this.#near = { of: marked, reach, cells };
  }

  isNear(x: number, y: number): boolean {
    const [c, r] = [Math.floor((x - this.#left) / this.#cell), Math.floor((y - this.#bottom) / this.#cell)];
    return (this.#near?.cells[r * this.#across + c] ?? 0) > 0;
  }

  /** All marked panels in a direction, into `farther` and `panels`. Returns how many. */
  above(x: number, y: number, dx: number, dy: number): number {
    const near = this.#near;
    this.farther.length = 0;
    this.panels.length = 0;
    if (!near) return 0;
    this.#search++;
    const cell = this.#cell;
    let c = Math.floor((x - this.#left) / cell);
    let r = Math.floor((y - this.#bottom) / cell);
    const [stepX, stepY] = [dx > 0 ? 1 : -1, dy > 0 ? 1 : -1];
    const [perX, perY] = [Math.abs(cell / dx), Math.abs(cell / dy)];
    let nextX = Math.abs((this.#left + (c + (dx > 0 ? 1 : 0)) * cell - x) / dx);
    let nextY = Math.abs((this.#bottom + (r + (dy > 0 ? 1 : 0)) * cell - y) / dy);
    while (c >= 0 && r >= 0 && c < this.#across && r < this.#up) {
      const i = r * this.#across + c;
      const kind = near.cells[i];
      if (!kind) break;
      if (kind === 2) {
        for (let k = this.#starts[i] ?? 0; k < (this.#starts[i + 1] ?? 0); k++) {
          const p = this.#inside[k] ?? 0;
          if (!near.of[p] || this.#seenIn[p] === this.#search) continue;
          this.#seenIn[p] = this.#search;
          const [ex, ey] = [this.#dx[p] ?? 0, this.#dy[p] ?? 0];
          const turned = dx * ey - dy * ex;
          if (Math.abs(turned) < BORDER.nothing) continue;
          const [ox, oy] = [(this.#x[p] ?? 0) - x, (this.#y[p] ?? 0) - y];
          const far = (ox * ey - oy * ex) / turned;
          const along = (ox * dy - oy * dx) / turned;
          if (far <= 0 || far > near.reach || along < 0 || along > (this.#length[p] ?? 0)) continue;
          this.farther.push(Math.max(0.05, far));
          this.panels.push(p);
        }
      }
      if (Math.min(nextX, nextY) > near.reach) break;
      if (nextX < nextY) {
        nextX += perX;
        c += stepX;
      } else {
        nextY += perY;
        r += stepY;
      }
    }
    return this.panels.length;
  }
}

const NEARBY = [
  [0, 0],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;
