import { type PaperModel, ROWS } from './paperModel.ts';

/** Light that shines through the paper from its other side. */
const THROUGH = 0.16;

export interface Lamp {
  /** Radians, seen from above: 0 is at the right of the design, a quarter turn at its top. */
  readonly around: number;
  /** Radians above the table */
  readonly up: number;
  /** Which part of the light on the table is from it, from 0 to 1. The rest comes from everywhere. */
  readonly share: number;
}

export type Rgb = readonly [number, number, number];

/** The light on strips of paper that stand on their edge. */
export class PaperLight {
  /** Of each corner of the mesh, as if nothing was around it: brighter on the side of the lamp */
  readonly free: Float32Array<ArrayBuffer>;
  readonly #columns: number;
  readonly #facing: Float32Array;
  readonly #capColumn: Int32Array;
  readonly #capRow: Int8Array;

  constructor({ mesh, columns }: PaperModel) {
    this.free = new Float32Array(mesh.strip.length);
    this.#columns = columns.count;
    this.#facing = columns.facing;
    this.#capColumn = columns.capColumn;
    this.#capRow = columns.capRow;
  }

  glance(lamp: Lamp, table: Rgb): void {
    const [sky, sun] = [1 - lamp.share, lamp.share / Math.tan(lamp.up)];
    const [lx, ly] = [Math.cos(lamp.around), Math.sin(lamp.around)];
    const mean = (table[0] + table[1] + table[2]) / 3;
    const freeAt = (c: number) => {
      const facing = (this.#facing[c * 2] ?? 0) * lx + (this.#facing[c * 2 + 1] ?? 0) * ly;
      const direct = sun * (Math.max(0, facing) + THROUGH * Math.max(0, -facing));
      return 0.5 * sky + 0.5 * mean + direct + THROUGH * 0.5;
    };
    for (let c = 0; c < this.#columns; c++) this.free.fill(freeAt(c), c * ROWS, (c + 1) * ROWS);
    for (let cap = 0; cap < this.#capColumn.length; cap++) {
      const [v, column] = [this.#columns * ROWS + cap * 4, this.#capColumn[cap] ?? 0];
      this.free.fill((this.#capRow[cap] ?? 0) < 0 ? 1 : freeAt(column), v, v + 4);
    }
  }
}
