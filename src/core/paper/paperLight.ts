import { type Panel, type PaperBox, type PaperModel, ROWS, STEP } from './paperModel.ts';
import { at, liftFor } from './shape.ts';
import { Walls } from './walls.ts';

/** Directions in which light is looked for, on each side of a wall. */
const RAYS = 16;
/** And toward the lamp, which is as large as a window. */
const LAMP_RAYS = 5;
const LAMP_WIDTH = (24 / 180) * Math.PI;
const LAMP_HEIGHT = 0.16;
/** Light that shines through the paper from its other side. */
export const THROUGH = 0.16;
/** Of the light on it, paper gives back at most this part, on both sides together. If it was more than all, light would grow with each bounce. */
export const GIVES = 0.92;
/** Where the light on the table is worked out, in heights of the paper from a wall: what its foot sees most, and its upper edge */
const [NEARER, FARTHER] = [0.7, 3];
/** How often light goes on from paper and table to paper. After that, less than 2% of it is left. */
const BOUNCES = 6;
/** How far away a wall can be to keep light off, in heights of the paper */
const REACH = 9;

export interface Lamp {
  /** Radians, seen from above: 0 is at the right of the design, a quarter turn at its top. */
  readonly around: number;
  /** Radians above the table */
  readonly up: number;
  /** Which part of the light on the table is from it, from 0 to 1. The rest comes from everywhere. */
  readonly share: number;
}

export type Rgb = readonly [number, number, number];

/** What the light on the paper depends on, besides its shape */
export interface Shine {
  readonly height: number;
  readonly lamp: Lamp;
  /** How much of each part of the light the strips and the table give back */
  readonly colors: readonly Rgb[];
  readonly table: Rgb;
}

/**
 * The light on strips of paper that stand on their edge.
 *
 * All walls are upright and equally high. So whether light gets somewhere can be told from above, in two dimensions: from a place on
 * a wall, how far away is the next wall in each direction? How steep the light has to be follows from that and the height.
 * That is fast enough to do it for a whole design at once, and it doesn't depend on where the camera is.
 */
export class PaperLight {
  /** Of each corner of the mesh */
  readonly light: Float32Array<ArrayBuffer>;
  /** The same as if nothing was around it, for as long as the right one isn’t there */
  readonly free: Float32Array<ArrayBuffer>;
  /**
   * The part of the light that was worked out last which doesn't come from the sky or the lamp, but from other paper and the table.
   * It changes slowly from place to place, so a picture only has to look for the rest again in each of its px.
   */
  readonly indirect: Float32Array<ArrayBuffer>;
  readonly #box: PaperBox;
  readonly #stripCount: number;
  readonly #columns: number;
  readonly #columnStrip: Uint16Array;
  readonly #facing: Float32Array;
  readonly #sampleAt: Float32Array;
  readonly #panelOf: Int32Array;
  readonly #panels: readonly Panel[];
  readonly #stationAlong: Float64Array;
  readonly #capColumn: Int32Array;
  readonly #capRow: Int8Array;
  #reach = 0;
  readonly #far: Float32Array;
  readonly #hit: Int32Array;

  constructor({ mesh, columns }: PaperModel) {
    const count = mesh.strip.length;
    this.light = new Float32Array(count * 3);
    this.free = new Float32Array(count);
    this.indirect = new Float32Array(count * 3);
    [this.#box, this.#stripCount] = [mesh.box, mesh.stripCount];
    this.#columns = columns.count;
    this.#columnStrip = columns.strip;
    this.#facing = columns.facing;
    this.#sampleAt = columns.sampleAt;
    this.#panelOf = columns.panelOf;
    this.#panels = columns.panels;
    this.#stationAlong = columns.stationAlong;
    this.#capColumn = columns.capColumn;
    this.#capRow = columns.capRow;
    this.#far = new Float32Array(columns.count * RAYS);
    this.#hit = new Int32Array(columns.count * RAYS);
  }

  readonly #lookAround = (): Walls => {
    const walls = new Walls(this.#panels, this.#reach);
    for (let c = 0; c < this.#columns; c++) {
      const [nx, ny] = [this.#facing[c * 2] ?? 0, this.#facing[c * 2 + 1] ?? 0];
      for (let k = 0; k < RAYS; k++) {
        const [cos, sin] = [COS[k] ?? 0, SIN[k] ?? 0];
        const [dx, dy] = [nx * cos - ny * sin, nx * sin + ny * cos];
        const panel = walls.next(
          this.#sampleAt[c * 2] ?? 0,
          this.#sampleAt[c * 2 + 1] ?? 0,
          dx,
          dy,
          this.#panelOf[c] ?? -1,
        );
        const i = c * RAYS + k;
        this.#far[i] = walls.far;
        this.#hit[i] = panel < 0 ? -1 : this.#columnAt(panel, walls.along, dx, dy);
      }
    }
    return walls;
  };
  #walls: Walls | null = null;

  /** The nearest place where light is known, on the side of a wall that a ray comes to. */
  #columnAt(panel: number, along: number, dx: number, dy: number): number {
    const { from, first, last, dx: px, dy: py } = at(this.#panels, panel);
    let [low, high] = [first, last];
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if ((this.#stationAlong[middle] ?? 0) - from <= along) low = middle;
      else high = middle;
    }
    const station =
      along - ((this.#stationAlong[low] ?? 0) - from) < (this.#stationAlong[high] ?? 0) - from - along
        ? low
        : high;
    return station * 2 + (dx * -py + dy * px < 0 ? 0 : 1);
  }

  #stripOf(panel: number): number {
    return this.#columnStrip[at(this.#panels, panel).first * 2] ?? 0;
  }

  /** The light on each side as if nothing was around it. That takes no time, and is what people see until the rest is there. */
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

  /** The light in the paper as it stands on the table, into `light`. */
  shine(shine: Shine): void {
    this.#shineInto(this.light, shine, null);
  }

  /**
   * The same with some strips lifted out, by their numbers. They have nothing beside them but each other, and get the light that comes
   * up from the rest, which looks like `others`. Where they were, there is more light now, and below them there is their shade.
   */
  shineAloft(shine: Shine, lifted: ReadonlySet<number>, others: Rgb): Float32Array<ArrayBuffer> {
    const light = new Float32Array(this.light.length);
    const isUp = Uint8Array.from({ length: this.#stripCount }, (_, i) => (lifted.has(i) ? 1 : 0));
    this.#shineInto(light, shine, isUp, others);
    return light;
  }

  /** The nearest walls once some strips are lifted. Most of them are still the same. */
  #nearestWithout(walls: Walls, isUp: Uint8Array): { readonly far: Float32Array; readonly hit: Int32Array } {
    const [far, hit] = [this.#far.slice(), this.#hit.slice()];
    const isUpPanel = this.#upPanels(isUp);
    for (let c = 0; c < this.#columns; c++) {
      const own = isUp[this.#columnStrip[c] ?? 0] ?? 0;
      const [nx, ny] = [this.#facing[c * 2] ?? 0, this.#facing[c * 2 + 1] ?? 0];
      for (let k = 0; k < RAYS; k++) {
        const i = c * RAYS + k;
        const before = hit[i] ?? -1;
        // Beyond nothing, there is still nothing.
        if (before < 0 || isUp[this.#columnStrip[before] ?? 0] === own) continue;
        const [cos, sin] = [COS[k] ?? 0, SIN[k] ?? 0];
        const [dx, dy] = [nx * cos - ny * sin, nx * sin + ny * cos];
        const [x, y] = [this.#sampleAt[c * 2] ?? 0, this.#sampleAt[c * 2 + 1] ?? 0];
        const panel = walls.next(x, y, dx, dy, this.#panelOf[c] ?? -1, isUpPanel, own);
        far[i] = walls.far;
        hit[i] = panel < 0 ? -1 : this.#columnAt(panel, walls.along, dx, dy);
      }
    }
    return { far, hit };
  }

  /** What the paper around it gives to the table beside each wall: half of it comes from this wall, and half from the others. */
  #givenToTable(given: Float32Array, hits: Int32Array): Float32Array {
    const mean = new Float32Array(this.#columns * 3);
    const all = new Float32Array(mean.length);
    for (let c = 0; c < this.#columns; c++) {
      let [red, green, blue] = [0, 0, 0];
      for (let i = c * ROWS * 3; i < (c + 1) * ROWS * 3; i += 3) {
        red += given[i] ?? 0;
        green += given[i + 1] ?? 0;
        blue += given[i + 2] ?? 0;
      }
      mean[c * 3] = red / ROWS;
      mean[c * 3 + 1] = green / ROWS;
      mean[c * 3 + 2] = blue / ROWS;
    }
    for (let c = 0; c < this.#columns; c++) {
      let [red, green, blue, count] = [0, 0, 0, 0];
      for (let k = c * RAYS; k < (c + 1) * RAYS; k++) {
        const hit = (hits[k] ?? -1) * 3;
        if (hit < 0) continue;
        red += mean[hit] ?? 0;
        green += mean[hit + 1] ?? 0;
        blue += mean[hit + 2] ?? 0;
        count++;
      }
      const share = 0.5 / Math.max(1, count);
      all[c * 3] = (mean[c * 3] ?? 0) / 2 + red * share;
      all[c * 3 + 1] = (mean[c * 3 + 1] ?? 0) / 2 + green * share;
      all[c * 3 + 2] = (mean[c * 3 + 2] ?? 0) / 2 + blue * share;
    }
    return all;
  }

  #upPanels(isUp: Uint8Array): Uint8Array {
    const all = new Uint8Array(this.#panels.length);
    for (let c = 0; c < this.#columns; c++) all[this.#panelOf[c] ?? 0] = isUp[this.#columnStrip[c] ?? 0] ?? 0;
    return all;
  }

  #shineInto(
    target: Float32Array,
    { height, lamp, colors, table }: Shine,
    isUp: Uint8Array | null,
    others: Rgb = WHITE,
  ): void {
    const columns = this.#columns;
    const [sky, sun] = [1 - lamp.share, lamp.share / Math.tan(lamp.up)];
    const first = new Float32Array(columns * ROWS * 3);
    const wallShare = new Float32Array(columns * RAYS * ROWS);
    /** From the sky and the lamp */
    const direct = new Float32Array(columns * ROWS);
    /** How much of what each place sees is the table, and how much of what the table beside it sees is paper */
    const [tableShare, hidden] = [new Float32Array(columns * ROWS), new Float32Array(columns)];
    /** What the table gets beside one wall, for each direction from there: close to it, and farther away */
    const tableLight = new Float64Array(RAYS * 2);
    // Only the light needs it, and it takes as long as the paper itself. Farther than now, or each step of a slider would need it again.
    if (height * REACH > this.#reach) {
      this.#reach = height * REACH * 1.5;
      this.#walls = null;
    }
    this.#walls ??= this.#lookAround();
    const walls = this.#walls;
    const { far: allFar, hit: allHit } = isUp
      ? this.#nearestWithout(walls, isUp)
      : { far: this.#far, hit: this.#hit };
    const isUpPanel = isUp && this.#upPanels(isUp);
    const lift = liftFor(height, this.#box.right - this.#box.left);
    if (isUpPanel) walls.mark(isUpPanel, lift * OVER);
    /** What the walls above keep off, and what they give back instead, for one column */
    const over = {
      sky: new Float64Array(ROWS),
      lamp: new Float64Array(ROWS * LAMP_RAYS),
      light: new Float64Array(ROWS * 3),
    };
    const ground = isUp && new Ground(this.#box, height, table);
    // The lifted ones last, because their light from below comes from the others
    for (const level of isUp ? [0, 1] : [0]) {
      for (let c = 0; c < columns; c++) {
        const strip = this.#columnStrip[c] ?? 0;
        if (isUp && isUp[strip] !== level) continue;
        const [x, y, own] = [
          this.#sampleAt[c * 2] ?? 0,
          this.#sampleAt[c * 2 + 1] ?? 0,
          this.#panelOf[c] ?? -1,
        ];
        const [nx, ny] = [this.#facing[c * 2] ?? 0, this.#facing[c * 2 + 1] ?? 0];
        const isBelow = isUpPanel !== null && level === 0 && walls.isNear(x, y);
        if (isBelow) {
          over.sky.fill(0);
          over.lamp.fill(0);
          over.light.fill(0);
          // Every other direction is enough for something soft.
          for (let k = 0; k < RAYS; k += 2) {
            const [cos, sin] = [COS[k] ?? 0, SIN[k] ?? 0];
            const count = walls.above(x, y, nx * cos - ny * sin, nx * sin + ny * cos);
            for (let i = 0; i < count; i++) {
              const away = walls.farther[i] ?? 1;
              const color = colors[this.#stripOf(walls.panels[i] ?? 0)] ?? WHITE;
              for (let row = 0; row < ROWS; row++) {
                const z = (height * row) / (ROWS - 1);
                // Only what isn't behind the nearest wall anyway
                const least = (height - z) / (allFar[c * RAYS + k] ?? 1);
                const [low, high] = [Math.max(least, (lift - z) / away), (lift + height - z) / away];
                if (high <= low) continue;
                const share = 2 * (WEIGHT[k] ?? 0) * (steepness(high) - steepness(low));
                over.sky[row] = (over.sky[row] ?? 0) + share;
                for (let i3 = 0; i3 < 3; i3++) {
                  over.light[row * 3 + i3] = (over.light[row * 3 + i3] ?? 0) + share * 0.5 * (color[i3] ?? 0);
                }
              }
            }
          }
        }
        // Where the lamp is, seen from this side of the wall
        const [lx, ly] = [Math.cos(lamp.around), Math.sin(lamp.around)];
        const [toLampX, toLampY] = [lx * nx + ly * ny, ly * nx - lx * ny];
        const lampFar: number[] = [];
        const lampFacing: number[] = [];
        for (let j = 0; j < LAMP_RAYS; j++) {
          const turn = lamp.around + LAMP_WIDTH * ((j + 0.5) / LAMP_RAYS - 0.5);
          const [dx, dy] = [Math.cos(turn), Math.sin(turn)];
          const toward = dx * nx + dy * ny;
          if (toward <= 0.02 || sun === 0) continue;
          if (isBelow) {
            const count = walls.above(x, y, dx, dy);
            for (let i = 0; i < count; i++) {
              const away = walls.farther[i] ?? 1;
              for (let row = 0; row < ROWS; row++) {
                const z = (height * row) / (ROWS - 1);
                const [low, high] = [Math.atan((lift - z) / away), Math.atan((lift + height - z) / away)];
                const kept = overLamp(lamp.up, low) - overLamp(lamp.up, high);
                const at = lampFar.length * ROWS + row;
                over.lamp[at] = Math.max(over.lamp[at] ?? 0, kept);
              }
            }
          }
          if (isUpPanel) walls.next(x, y, dx, dy, own, isUpPanel, level);
          else walls.next(x, y, dx, dy, own);
          lampFar.push(walls.far);
          lampFacing.push(toward);
        }
        const facing = lx * nx + ly * ny;
        const toLampFar = lampFar[lampFar.length >> 1] ?? 1e6;
        let [skyOnTable, onTable] = [0, 0];
        for (let k = 0; k < RAYS; k++) {
          const far = allFar[c * RAYS + k] ?? 1;
          const [cos, sin] = [COS[k] ?? 0, SIN[k] ?? 0];
          for (let i = 0; i < 2; i++) {
            const away = Math.min(far / 2, height * (i === 0 ? NEARER : FARTHER));
            const open = (openOver(away * cos, height) + openOver(far - away, height)) / 2;
            // The lamp is behind this wall, or it may be behind the one across.
            let lit = 1;
            if (facing < 0) lit = overLamp(lamp.up, Math.atan((-facing * height) / (away * cos)));
            else if (toLampFar < 1e6) {
              const left = toLampFar - away * (toLampX * cos + toLampY * sin);
              lit = overLamp(lamp.up, Math.atan(height / Math.max(0.05, left)));
            }
            tableLight[k * 2 + i] = sky * open + lamp.share * lit;
            skyOnTable += (cos * open) / 2;
            onTable += (cos * (tableLight[k * 2 + i] ?? 0)) / 2;
          }
        }
        [skyOnTable, onTable] = [skyOnTable / COSINES, onTable / COSINES];
        hidden[c] = 1 - skyOnTable;
        for (let row = 0; row < ROWS; row++) {
          const z = (height * row) / (ROWS - 1);
          let [fromSky, fromTable, lightFromTable, fromLamp] = [0, 0, 0, 0];
          const i = (c * ROWS + row) * 3;
          for (let k = 0; k < RAYS; k++) {
            const far = allFar[c * RAYS + k] ?? 1;
            const [above, below] = [steepness((height - z) / far), steepness(-z / far)];
            const weight = WEIGHT[k] ?? 0;
            const sideways = level === 1 ? 1 + SKEW * (toLampX * (COS[k] ?? 0) + toLampY * (SIN[k] ?? 0)) : 1;
            fromSky += weight * (Math.PI / 4 - above) * sideways;
            wallShare[(c * RAYS + k) * ROWS + row] = weight * (above - below);
            const share = weight * (below + Math.PI / 4);
            if (ground && level === 1) {
              const [cos, sin] = [COS[k] ?? 0, SIN[k] ?? 0];
              ground.add(
                first,
                i,
                share,
                x,
                y,
                nx * cos - ny * sin,
                nx * sin + ny * cos,
                lift - height / 2 + z,
              );
            } else {
              const [near, away] = [tableLight[k * 2] ?? 0, tableLight[k * 2 + 1] ?? 0];
              fromTable += share;
              lightFromTable += share * (near + ((away - near) * row) / (ROWS - 1));
            }
          }
          tableShare[c * ROWS + row] = fromTable;
          for (let j = 0; j < lampFar.length; j++) {
            const least = Math.atan((height - z) / (lampFar[j] ?? 1));
            const free = overLamp(lamp.up, least) - (isBelow ? (over.lamp[j * ROWS + row] ?? 0) : 0);
            fromLamp += ((lampFacing[j] ?? 0) * Math.max(0, free)) / LAMP_RAYS;
          }
          if (isBelow) fromSky = Math.max(0, fromSky - (over.sky[row] ?? 0));
          direct[c * ROWS + row] = sky * fromSky + sun * fromLamp;
          for (let channel = 0; channel < 3; channel++) {
            first[i + channel] =
              (first[i + channel] ?? 0) +
              sky * fromSky +
              sun * fromLamp +
              (table[channel] ?? 0) * lightFromTable +
              (isBelow ? (over.light[row * 3 + channel] ?? 0) : 0);
          }
        }
        if (ground && level === 0) {
          // Others only lose their colors for the eye, but nobody should see a color without a source.
          const upper = (c * ROWS + ROWS - 2) * 3;
          const mean = ((first[upper] ?? 0) + (first[upper + 1] ?? 0) + (first[upper + 2] ?? 0)) / 3;
          ground.collect(x, y, onTable, [others[0] * mean, others[1] * mean, others[2] * mean]);
        }
      }
    }
    // Then from wall to wall, and from walls to the table and back, which is what makes the colors glow
    let light = first;
    for (let bounce = 0; bounce < BOUNCES; bounce++) {
      const given = new Float32Array(light.length);
      for (let c = 0; c < columns; c++) {
        const color = colors[this.#columnStrip[c] ?? 0] ?? WHITE;
        for (let channel = 0; channel < 3; channel++) {
          const gives = Math.min(GIVES / (1 + THROUGH), color[channel] ?? 0);
          const [own, other] = [c * ROWS * 3 + channel, (c ^ 1) * ROWS * 3 + channel];
          for (let i = 0; i < ROWS * 3; i += 3)
            given[own + i] = gives * ((light[own + i] ?? 0) + THROUGH * (light[other + i] ?? 0));
        }
      }
      const next = first.slice();
      const onTable = this.#givenToTable(given, allHit);
      for (let c = 0; c < columns; c++) {
        for (let channel = 0; channel < 3; channel++) {
          const back = (table[channel] ?? 0) * (hidden[c] ?? 0) * (onTable[c * 3 + channel] ?? 0);
          for (let row = 0; row < ROWS; row++) {
            const to = (c * ROWS + row) * 3 + channel;
            next[to] = (next[to] ?? 0) + back * (tableShare[c * ROWS + row] ?? 0);
          }
        }
        for (let k = 0; k < RAYS; k++) {
          const hit = allHit[c * RAYS + k] ?? -1;
          if (hit < 0) continue;
          for (let row = 0; row < ROWS; row++) {
            const share = wallShare[(c * RAYS + k) * ROWS + row] ?? 0;
            const [to, from] = [(c * ROWS + row) * 3, (hit * ROWS + row) * 3];
            next[to] = (next[to] ?? 0) + share * (given[from] ?? 0);
            next[to + 1] = (next[to + 1] ?? 0) + share * (given[from + 1] ?? 0);
            next[to + 2] = (next[to + 2] ?? 0) + share * (given[from + 2] ?? 0);
          }
        }
      }
      light = next;
    }
    for (let c = 0; c < columns; c++) {
      const gain = isUp?.[this.#columnStrip[c] ?? 0] ? GAIN : 1;
      for (let row = 0; row < ROWS; row++) {
        const v = c * ROWS + row;
        for (let i = 0; i < 3; i++) {
          target[v * 3 + i] =
            gain * ((light[v * 3 + i] ?? 0) + THROUGH * (light[((c ^ 1) * ROWS + row) * 3 + i] ?? 0));
          const straight = (direct[v] ?? 0) + THROUGH * (direct[(c ^ 1) * ROWS + row] ?? 0);
          this.indirect[v * 3 + i] = Math.max(0, (target[v * 3 + i] ?? 0) - gain * straight);
        }
      }
    }
    for (let cap = 0; cap < this.#capColumn.length; cap++) {
      const [column, row] = [this.#capColumn[cap] ?? 0, this.#capRow[cap] ?? 0];
      for (let k = 0; k < 4; k++) {
        const v = columns * ROWS + cap * 4 + k;
        for (let i = 0; i < 3; i++) {
          const from = (column * ROWS + row) * 3 + i;
          target[v * 3 + i] = row < 0 ? 1 : (target[from] ?? 0);
          this.indirect[v * 3 + i] = row < 0 ? 0 : (this.indirect[from] ?? 0);
        }
      }
    }
  }
}

/** How much brighter the sky is on the side of the lamp, for lifted strips. In the paper, walls beside walls show their folds. In the
 * open, all that are turned away from the lamp would look the same. */
export const SKEW = 0.6;
/** Lifted strips are what somebody looks at. So they get a bit more light than they would. */
export const GAIN = 1.25;
/** How far away, in heights of the lift, strips above still keep off light that counts */
const OVER = 2;

/** How much of its half of the sky a place on the table sees over a wall that is this far away, from 0 to 1 */
const openOver = (away: number, height: number): number => away / Math.sqrt(away * away + height * height);
/** How much of the lamp is above an angle, from 0 to 1 */
const overLamp = (up: number, angle: number): number => smooth((up - angle) / LAMP_HEIGHT / 2 + 0.5);

/** The light that comes up from paper and table to strips that are lifted, in large squares */
class Ground {
  readonly #box: PaperBox;
  readonly #height: number;
  readonly #table: Rgb;
  readonly #across: number;
  readonly #up: number;
  /** For each square: the number of places, the light on the table there, and what the paper gives back of each color */
  readonly #sums: Float64Array;

  constructor(box: PaperBox, height: number, table: Rgb) {
    [this.#box, this.#height, this.#table] = [box, height, table];
    this.#across = Math.ceil((box.right - box.left) / SQUARE) + 1;
    this.#up = Math.ceil((box.top - box.bottom) / SQUARE) + 1;
    this.#sums = new Float64Array(this.#across * this.#up * 5);
  }

  #squareAt(x: number, y: number): number {
    const [c, r] = [Math.floor((x - this.#box.left) / SQUARE), Math.floor((y - this.#box.bottom) / SQUARE)];
    return c < 0 || r < 0 || c >= this.#across || r >= this.#up ? -1 : (r * this.#across + c) * 5;
  }

  collect(x: number, y: number, onTable: number, given: readonly number[]): void {
    const i = this.#squareAt(x, y);
    if (i < 0) return;
    [1, onTable, ...given].forEach((one, k) => {
      this.#sums[i + k] = (this.#sums[i + k] ?? 0) + one;
    });
  }

  /** From `above` px higher, and in one direction. Half of that light comes from far away, and half from close by. */
  add(
    light: Float32Array,
    to: number,
    share: number,
    x: number,
    y: number,
    dx: number,
    dy: number,
    above: number,
  ): void {
    for (const steep of [0.45, 1.4]) {
      const away = above / steep;
      const i = this.#squareAt(x + dx * away, y + dy * away);
      const count = i < 0 ? 0 : (this.#sums[i] ?? 0);
      // Two places, one on each side, for each STEP px of a wall. Seen at an angle, walls hide what is behind them.
      const paper = 1 - Math.exp((((-count * STEP) / 2 / SQUARE ** 2) * this.#height) / steep);
      for (let channel = 0; channel < 3; channel++) {
        const onTable = count > 0 ? (this.#sums[i + 1] ?? 0) / count : 1;
        const fromPaper = count > 0 ? (this.#sums[i + 2 + channel] ?? 0) / count : 0;
        const given = paper * fromPaper + (1 - paper) * onTable * (this.#table[channel] ?? 0);
        light[to + channel] = (light[to + channel] ?? 0) + 0.5 * share * given;
      }
    }
  }
}
/** px of the design */
const SQUARE = 16;

const WHITE: Rgb = [1, 1, 1];
const smooth = (value: number): number => {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
};

/** The directions on one side of a wall, evenly spread, and how much light from each counts: less if it comes from the side. */
const TURNS = Array.from({ length: RAYS }, (_, k) => ((k + 0.5) / RAYS - 0.5) * Math.PI);
const COS = Float64Array.from(TURNS, Math.cos);
const SIN = Float64Array.from(TURNS, Math.sin);
const WEIGHT = Float64Array.from(COS, (cos) => cos / RAYS);
const COSINES = COS.reduce((sum, cos) => sum + cos, 0);

/** For light on a wall from the horizon up to an angle with this tangent. */
const steepness = (tangent: number): number => (Math.atan(tangent) + tangent / (1 + tangent * tangent)) / 2;
