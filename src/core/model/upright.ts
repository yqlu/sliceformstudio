import { type Radians, radians } from '../brand.ts';
import type { Point } from '../geometry/space.ts';
import { add, distance, scale } from '../geometry/vector.ts';
import { LOOKS_SYMMETRIC } from '../tolerances.ts';
import { shapeVertices } from './shape.ts';
import type { TileDef, TileShape } from './tile.ts';

type At = Point<'tile'>;

/**
 * How far a tile is turned in the palette, clockwise. New copies start out like that.
 *
 * A tile that is its own mirror image stands so that its left and right half are alike. If that leaves a choice, it lies
 * rather than stands, then rests on an edge, then has its heavier end at the bottom. All others stay as they came.
 */
export function uprightTurn({ shape, turn = radians(0) }: Pick<TileDef, 'shape' | 'turn'>): Radians {
  const known = turns.get(shape);
  const best = known === undefined ? bestTurn(shapeVertices(shape)) : known;
  turns.set(shape, best);
  return best ?? turn;
}

/** null for a shape without mirror symmetry. */
const turns = new WeakMap<TileShape, Radians | null>();

function bestTurn(corners: readonly At[]): Radians | null {
  const middle = scale(corners.reduce(add), 1 / corners.length);
  const around = corners.map(({ x, y }) => ({ x: x - middle.x, y: y - middle.y }));
  const turnsToTry = mirrorAxes(around).flatMap((axis) => [Math.PI / 2 - axis, -Math.PI / 2 - axis]);
  const looks = turnsToTry.map((turn) => looksOf(around, turn));
  const [best] = looks.sort(byPreference);
  if (!best) return null;
  // Regular tiles lie like this already, but for rounding.
  return radians(Math.abs(best.turn) < 1e-9 ? 0 : best.turn);
}

/** The angles of all lines through the middle that bring a polygon onto itself, from 0 to 180 degrees. */
function mirrorAxes(corners: readonly At[]): readonly number[] {
  return corners.flatMap((_, k) => {
    // A mirror brings corner i to corner k - i. The product of the two as complex numbers then has twice the angle of the axis.
    const pairs = corners.map((a, i) => [a, corners.at((k - i) % corners.length) ?? a] as const);
    const sum = pairs.map(([a, b]) => ({ x: a.x * b.x - a.y * b.y, y: a.x * b.y + a.y * b.x })).reduce(add);
    const axis = Math.atan2(sum.y, sum.x) / 2;
    const [cos, sin] = [Math.cos(2 * axis), Math.sin(2 * axis)];
    const isMirror = pairs.every(
      ([{ x, y }, b]) => distance({ x: x * cos + y * sin, y: x * sin - y * cos }, b) < LOOKS_SYMMETRIC,
    );
    return isMirror ? [(axis + Math.PI) % Math.PI] : [];
  });
}

function looksOf(corners: readonly At[], turn: number) {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const turned = corners.map(({ x, y }) => ({ x: x * cos - y * sin, y: x * sin + y * cos }));
  const [xs, ys] = [turned.map(({ x }) => x), turned.map(({ y }) => y)];
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
  const [width, height] = [Math.max(...xs) - Math.min(...xs), bottom - top];
  const isDown = ys.map((y) => bottom - y < LOOKS_SYMMETRIC);
  const [first] = turned;
  return {
    turn: Math.atan2(sin, cos),
    /** Larger is better, and the first one that differs by more than rounding decides. */
    points: [
      width / height,
      isDown.some((down, i) => down && isDown[(i + 1) % isDown.length]) ? 1 : 0,
      (areaMiddle(turned) - (top + bottom) / 2) / height,
      width / 100,
      // What is left looks the same. By the first corner, because exact and rounded shapes lie differently in their frames.
      (first?.y ?? 0) / 100,
      (first?.x ?? 0) / 100,
    ],
  };
}
type Looks = ReturnType<typeof looksOf>;

function byPreference(a: Looks, b: Looks): number {
  const at = a.points.findIndex((point, i) => Math.abs(point - (b.points[i] ?? 0)) > 0.005);
  return at < 0 ? 0 : (b.points[at] ?? 0) - (a.points[at] ?? 0);
}

/** How far down the middle of the area is. */
function areaMiddle(corners: readonly At[]): number {
  let [area, moment] = [0, 0];
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length] ?? a;
    const part = a.x * b.y - b.x * a.y;
    area += part;
    moment += part * (a.y + b.y);
  });
  return moment / (3 * area);
}
