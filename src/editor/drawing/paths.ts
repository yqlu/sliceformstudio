import type { Affine, Point, Space } from '../../core/geometry/space.ts';
import type { Line } from '../../core/geometry/vector.ts';
import { shapeVertices } from '../../core/model/shape.ts';
import type { TileDef, TileShape } from '../../core/model/tile.ts';
import { generateStrands } from '../../core/pattern/generate.ts';
import type { Strand } from '../../core/pattern/strand.ts';

/** 0.001 px: still exact enough at the largest zoom. */
const short = (value: number): number => Math.round(value * 1000) / 1000;

const line = (points: readonly Point<Space>[]): string =>
  points.map(({ x, y }, i) => `${i === 0 ? 'M' : 'L'}${short(x)} ${short(y)}`).join('');

export const polygonPath = (corners: readonly Point<Space>[]): string => `${line(corners)}Z`;
export const segmentsPath = (segments: readonly Line<Space>[]): string => segments.map(line).join('');
/** All in one path. Drawing one long path is much faster than drawing many short ones. */
export const strandsPath = (strands: readonly Strand[]): string =>
  strands.map(({ vertices }) => line(vertices)).join('');

/** Lines of no length, which round ends turn into dots. */
export const dotsPath = (points: readonly Point<Space>[]): string =>
  points.map((point) => `${line([point])}h0`).join('');

export const outlinePath = (shape: TileShape): string => polygonPath(shapeVertices(shape));

const strandPaths = new WeakMap<TileDef, string>();

/** The strands that a definition's motif makes, in the tile frame. */
export function motifPath(def: TileDef): string {
  let path = strandPaths.get(def);
  if (path === undefined) {
    path = strandsPath(generateStrands(def));
    strandPaths.set(def, path);
  }
  return path;
}

/** For the transform attribute of SVG and the transform property of CSS. */
export const matrix = ({ a, b, c, d, e, f }: Affine<Space, Space>): string =>
  `matrix(${a},${b},${c},${d},${e},${f})`;
