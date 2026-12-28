import { GIVES, type Lamp, type Rgb } from '../../src/core/paper/paperLight.ts';

/** Walls of paper that go up on the canvas at some x, with the design's middle in their middle. */
export interface Walls {
  readonly xs: readonly number[];
  readonly length: number;
  readonly height: number;
  readonly lamp: Lamp;
  readonly colors: readonly Rgb[];
  readonly table: Rgb;
}

const PATHS = 60_000;
/** As in PaperLight: what shines through paper, and how large the lamp is, in radians to each side. */
const [THROUGH, LAMP_WIDTH, LAMP_HEIGHT] = [0.16, (12 / 180) * Math.PI, 0.16];
const HALF = 0.21;

/**
 * The mean light in the middle of a wall, on one side, by following single rays from there to the sky, however often they are thrown
 * back. That takes far too long for a design, but nothing in it is simplified.
 */
export function tracedLight(walls: Walls, strip: number, side: 'left' | 'right'): Rgb {
  const { xs, length, height, lamp, colors, table } = walls;
  const random = seeded();
  const sum: [number, number, number] = [0, 0, 0];

  /** The wall that a ray comes to first, if there is one. */
  const next = (x: number, y: number, z: number, dx: number, dy: number, dz: number) => {
    let [far, wall] = [Infinity, -1];
    xs.forEach((at, i) => {
      const away = (at - Math.sign(dx) * HALF - x) / dx;
      if (!(away > 1e-9) || away >= far) return;
      const [there, up] = [y + dy * away, z + dz * away];
      if (Math.abs(there) <= length / 2 && up >= 0 && up <= height) [far, wall] = [away, i];
    });
    return { far, wall };
  };

  for (let path = 0; path < PATHS; path++) {
    let [wall, facing] = [strip, side === 'right' ? 1 : -1];
    let [x, y, z] = [0, (random() - 0.5) * 2, random() * height];
    const left: [number, number, number] = [1, 1, 1];
    const add = (light: number) => {
      for (const i of [0, 1, 2] as const) sum[i] += (left[i] * light) / PATHS;
    };
    for (let bounce = 0; bounce < 60; bounce++) {
      const isTable = wall < 0;
      if (!isTable) {
        // Light from the other side comes through as well.
        for (const i of [0, 1, 2] as const) left[i] *= 1 + THROUGH;
        if (random() < THROUGH / (1 + THROUGH)) facing = -facing;
        x = (xs[wall] ?? 0) + facing * HALF;
      }
      const [around, up] = [
        lamp.around + (random() * 2 - 1) * LAMP_WIDTH,
        lamp.up + (random() * 2 - 1) * LAMP_HEIGHT,
      ];
      const [lx, ly, lz] = [Math.cos(up) * Math.cos(around), Math.cos(up) * Math.sin(around), Math.sin(up)];
      const toLamp = isTable ? lz : facing * lx;
      if (toLamp > 0 && next(x, y, z, lx, ly, lz).wall < 0) add((lamp.share / Math.sin(lamp.up)) * toLamp);
      // More often where it counts more: a point on a sphere that touches the surface
      const [high, turn] = [random() * 2 - 1, random() * 2 * Math.PI];
      const flat = Math.sqrt(1 - high * high);
      const [ox, oy, oz] = [
        flat * Math.cos(turn) + (isTable ? 0 : facing),
        flat * Math.sin(turn),
        high + (isTable ? 1 : 0),
      ];
      const { far, wall: hit } = next(x, y, z, ox, oy, oz);
      if (hit < 0 && oz >= 0) {
        add(1 - lamp.share);
        break;
      }
      const away = hit < 0 ? -z / oz : far;
      [x, y, z] = [x + ox * away, y + oy * away, hit < 0 ? 0 : z + oz * away];
      const color = hit < 0 ? table : (colors[hit] ?? table);
      const most = hit < 0 ? 1 : GIVES / (1 + THROUGH);
      for (const i of [0, 1, 2] as const) left[i] *= Math.min(most, color[i]);
      if (hit >= 0) facing = -Math.sign(ox);
      wall = hit;
      if (Math.max(...left) < 0.001) break;
    }
  }
  return sum;
}

/** Always the same numbers, so that a test never fails by chance. */
function seeded(): () => number {
  let state = 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}
