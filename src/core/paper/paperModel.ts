import { LEAST_CREASE, SAME_CORNER, SAME_NODE } from '../tolerances.ts';
import type { PaperStrip } from './paperStrips.ts';
import { at, inSpace, mitered, runsOf, slitFor } from './shape.ts';

/** From the bottom to the top of a wall. The middle one is where slits end. */
export const ROWS = 7;
const HALF = 3;
/** px between places where light is worked out. */
export const STEP = 4;

/** A straight part of a strip between two bends. */
export interface Panel {
  readonly x1: number;
  readonly y1: number;
  readonly dx: number;
  readonly dy: number;
  readonly length: number;
  readonly from: number;
  /** The first and last place along it. */
  readonly first: number;
  readonly last: number;
}

/** What the graphics card needs of it. A place on a wall has `ROWS` corners on each side, one above the other. */
export interface PaperMesh {
  readonly stripCount: number;
  /** x, y and how high from 0 to 1 */
  readonly positions: Float32Array<ArrayBuffer>;
  readonly strip: Float32Array<ArrayBuffer>;
  /** px along the strip */
  readonly along: Float32Array<ArrayBuffer>;
  /** x and y from where the extension of a strip begins, in there, and 0 everywhere else */
  readonly tips: Float32Array<ArrayBuffer>;
  /** 1 for the cut edges of the paper */
  readonly edge: Float32Array<ArrayBuffer>;
  readonly indices: Uint32Array<ArrayBuffer>;
  readonly box: PaperBox;
}
export interface PaperBox {
  readonly left: number;
  readonly right: number;
  readonly bottom: number;
  readonly top: number;
}

/**
 * Where the light on it has to be known: at each side of each place along a strip, called a column, because all of its corners are
 * above one another. They come first in the mesh, and after them caps with 4 corners, which have the light of a column.
 */
export interface Columns {
  readonly count: number;
  readonly strip: Uint16Array;
  /** Which way each one looks, as x and y */
  readonly facing: Float32Array;
  /** A bit in front of the paper */
  readonly sampleAt: Float32Array;
  readonly panelOf: Int32Array;
  readonly panels: readonly Panel[];
  /** px along the strip, for each two of them */
  readonly stationAlong: Float64Array;
  readonly capColumn: Int32Array;
  /** The row of that column, or −1 for an upper edge, which is always in the light */
  readonly capRow: Int8Array;
}

/** Strips of paper that stand on their edge, with bends and slits, as one mesh. */
export class PaperModel {
  readonly mesh: PaperMesh;
  readonly columns: Columns;

  constructor(strips: readonly PaperStrip[], thickness: number, extension: number) {
    const slit = slitFor(strips, thickness);
    const half = thickness / 2;
    const stations: {
      x: number;
      y: number;
      ox: number;
      oy: number;
      nx: number;
      ny: number;
      s: number;
      strip: number;
      panel: number;
      readonly tx: number;
      readonly ty: number;
    }[] = [];
    const panels: Panel[] = [];
    const faces: number[] = [];
    interface Cap {
      readonly corners: readonly (readonly [station: number, side: number, high: number])[];
      readonly column: number;
      readonly row: number;
    }
    const caps: Cap[] = [];

    strips
      .flatMap((whole, id) => runsOf(whole).map((strip) => ({ strip, id })))
      .forEach(({ strip, id }) => {
        const nodes = inSpace(strip);
        if (nodes.length < 2) return;
        const s: number[] = [0];
        nodes.slice(1).forEach((node, i) => {
          s.push((s[i] ?? 0) + Math.hypot(node.x - at(nodes, i).x, node.y - at(nodes, i).y));
        });
        const direction = (i: number) => {
          const [from, to] = [at(nodes, i), at(nodes, i + 1)];
          const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
          return { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
        };
        const gaps = nodes.flatMap(({ cut }, i) =>
          cut ? [{ from: at(s, i) - slit / 2, to: at(s, i) + slit / 2, over: cut.over }] : [],
        );
        // Bends, and with them the straight parts between them
        const bends = [0];
        for (let i = 1; i < nodes.length - 1; i++) {
          const [a, b] = [direction(i - 1), direction(i)];
          if (Math.abs(a.x * b.y - a.y * b.x) > LEAST_CREASE || a.x * b.x + a.y * b.y < 0) bends.push(i);
        }
        bends.push(nodes.length - 1);
        const firstStation = stations.length;
        bends.slice(1).forEach((end, p) => {
          const begin = at(bends, p);
          const [a, b] = [at(nodes, begin), at(nodes, end)];
          const [from, to] = [at(s, begin), at(s, end)];
          const length = Math.max(SAME_NODE, Math.hypot(b.x - a.x, b.y - a.y));
          const [dx, dy] = [(b.x - a.x) / length, (b.y - a.y) / length];
          const panel = panels.length;
          const first = stations.length;
          const before = p > 0 ? direction(begin - 1) : null;
          const after = end < nodes.length - 1 ? direction(end) : null;
          const places = placesAlong(
            from,
            to,
            gaps.flatMap((gap) => [gap.from, gap.to]),
          );
          places.forEach((place, k) => {
            const beside = k === 0 ? before : k === places.length - 1 ? after : null;
            const [ox, oy] = mitered(-dy, dx, beside ? -beside.y : -dy, beside ? beside.x : dx);
            const share = place - from;
            // From where the extension begins, along it
            const [past, short] = [place - (at(s, s.length - 1) - extension), extension - place];
            const tip = strip.tips.end && past > 0 ? past : strip.tips.start && short > 0 ? -short : 0;
            stations.push({
              x: a.x + dx * share,
              y: a.y + dy * share,
              ox: ox * half,
              oy: oy * half,
              nx: -dy,
              ny: dx,
              s: place,
              strip: id,
              panel,
              tx: dx * tip,
              ty: dy * tip,
            });
          });
          panels.push({ x1: a.x, y1: a.y, dx, dy, length, from, first, last: stations.length - 1 });
        });
        // Walls and cut edges between neighbors
        const present = (station: number): readonly [bottom: boolean, top: boolean] => {
          const middle = (at(stations, station).s + at(stations, station + 1).s) / 2;
          const cut = gaps.filter((gap) => middle > gap.from && middle < gap.to);
          return [!cut.some(({ over }) => over), !cut.some(({ over }) => !over)];
        };
        let last: readonly [boolean, boolean] = [false, false];
        const close = (station: number, now: readonly [boolean, boolean]) => {
          for (const [part, low, high] of [
            [0, 0, 0.5],
            [1, 0.5, 1],
          ] as const) {
            if (now[part] === last[part]) continue;
            caps.push({
              corners: [
                [station, 0, low],
                [station, 1, low],
                [station, 1, high],
                [station, 0, high],
              ],
              column: station * 2,
              row: part ? 5 : 1,
            });
          }
          last = now;
        };
        const isEndless = strip.closed;
        for (let i = firstStation; i < stations.length - 1; i++) {
          if (at(stations, i).panel !== at(stations, i + 1).panel) continue;
          const now = present(i);
          if (i === firstStation && isEndless) last = now;
          close(i, now);
          const [bottom, top] = now;
          for (const side of [0, 1]) {
            const [a, b] = [(i * 2 + side) * ROWS, ((i + 1) * 2 + side) * ROWS];
            for (let row = bottom ? 0 : HALF; row < (top ? ROWS - 1 : HALF); row++) {
              const quad = [a + row, b + row, b + row + 1, a + row, b + row + 1, a + row + 1];
              faces.push(...(side ? quad : quad.toReversed()));
            }
          }
          const flat = (high: number, row: number, isUp: boolean) => {
            const corners = [
              [i, 0, high],
              [i, 1, high],
              [i + 1, 1, high],
              [i + 1, 0, high],
            ] as const;
            caps.push({ corners: isUp ? corners : corners.toReversed(), column: i * 2, row });
          };
          if (top) flat(1, -1, true);
          if (bottom) flat(0, 0, false);
          if (top !== bottom) flat(0.5, HALF, bottom);
        }
        if (!isEndless) close(stations.length - 1, [false, false]);
      });

    const columns = stations.length * 2;
    const count = columns * ROWS + caps.length * 4;
    const positions = new Float32Array(count * 3);
    const strip = new Float32Array(count);
    const along = new Float32Array(count);
    const tips = new Float32Array(count * 2);
    const edge = new Float32Array(count);
    const columnStrip = new Uint16Array(columns);
    const facing = new Float32Array(columns * 2);
    const sampleAt = new Float32Array(columns * 2);
    const panelOf = new Int32Array(columns);
    const box = { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity };
    stations.forEach((one, i) => {
      const panel = at(panels, one.panel);
      // Right in a corner, a place is on both walls. A bit away from it, it is clear on which side it is.
      const inset = Math.min(0.5, panel.length / 4);
      const share = Math.min(panel.length - inset, Math.max(inset, one.s - panel.from));
      for (const side of [0, 1]) {
        const [sign, column] = [side ? -1 : 1, i * 2 + side];
        columnStrip[column] = one.strip;
        panelOf[column] = one.panel;
        facing.set([one.nx * sign, one.ny * sign], column * 2);
        sampleAt.set(
          [
            panel.x1 + panel.dx * share + one.nx * sign * (half + 0.02),
            panel.y1 + panel.dy * share + one.ny * sign * (half + 0.02),
          ],
          column * 2,
        );
        for (let row = 0; row < ROWS; row++) {
          const v = column * ROWS + row;
          positions.set([one.x + one.ox * sign, one.y + one.oy * sign, row / (ROWS - 1)], v * 3);
          strip[v] = one.strip;
          along[v] = one.s;
          tips.set([one.tx, one.ty], v * 2);
        }
      }
      box.left = Math.min(box.left, one.x);
      box.right = Math.max(box.right, one.x);
      box.bottom = Math.min(box.bottom, one.y);
      box.top = Math.max(box.top, one.y);
    });
    const capColumn = new Int32Array(caps.length);
    const capRow = new Int8Array(caps.length);
    caps.forEach(({ corners, column, row }, i) => {
      const v = columns * ROWS + i * 4;
      capColumn[i] = column;
      capRow[i] = row;
      corners.forEach(([station, side, high], k) => {
        const one = at(stations, station);
        const sign = side ? -1 : 1;
        positions.set([one.x + one.ox * sign, one.y + one.oy * sign, high], (v + k) * 3);
        strip[v + k] = one.strip;
        along[v + k] = one.s;
        tips.set([one.tx, one.ty], (v + k) * 2);
        edge[v + k] = 1;
      });
      faces.push(v, v + 1, v + 2, v, v + 2, v + 3);
    });
    const indices = Uint32Array.from(faces);
    this.mesh = { stripCount: strips.length, positions, strip, along, tips, edge, indices, box };
    this.columns = {
      count: columns,
      strip: columnStrip,
      ...{ facing, sampleAt, panelOf, panels },
      stationAlong: Float64Array.from(stations, ({ s }) => s),
      ...{ capColumn, capRow },
    };
  }
}

/** Close to each other near bends and slits, where the light changes fast. */
function placesAlong(from: number, to: number, cuts: readonly number[]): readonly number[] {
  const fixed = [from, ...cuts.filter((cut) => cut > from + SAME_CORNER && cut < to - SAME_CORNER), to].sort(
    (a, b) => a - b,
  );
  const places = [from];
  fixed.slice(1).forEach((end, i) => {
    const begin = at(fixed, i);
    if (end - begin > 4) places.push(begin + 1);
    const [left, right] = end - begin > 4 ? [begin + 1, end - 1] : [begin, end];
    const parts = Math.max(1, Math.round((right - left) / STEP));
    for (let k = 1; k < parts; k++) places.push(left + ((right - left) * k) / parts);
    if (end - begin > 4) places.push(end - 1);
    places.push(end);
  });
  return places;
}
