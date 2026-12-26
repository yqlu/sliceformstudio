import type { Affine, Point, Space } from '../../core/geometry/space.ts';
import type { Line } from '../../core/geometry/vector.ts';
import { shapeVertices } from '../../core/model/shape.ts';
import { isDrawn, type TileDef, type TileShape } from '../../core/model/tile.ts';
import { generateStrands } from '../../core/pattern/generate.ts';
import type { Strand } from '../../core/pattern/strand.ts';

/** 0.001 px: still exact enough at the largest zoom. */
const short = (value: number): number => Math.round(value * 1000) / 1000;

const line = (points: readonly Point<Space>[]): string =>
  points.map(({ x, y }, i) => `${i === 0 ? 'M' : 'L'}${short(x)} ${short(y)}`).join('');

export const polygonPath = (corners: readonly Point<Space>[]): string => `${line(corners)}Z`;
export const segmentsPath = (segments: readonly Line<Space>[]): string => segments.map(line).join('');

const known = new WeakMap<readonly Strand[], string>();

/** All in one path. Drawing one long path is much faster than drawing many short ones. */
export function strandsPath(strands: readonly Strand[]): string {
  const path = known.get(strands) ?? strands.map(({ vertices }) => line(vertices)).join('');
  known.set(strands, path);
  return path;
}

/** Lines of no length, which round ends turn into dots. */
export const dotsPath = (points: readonly Point<Space>[]): string =>
  points.map((point) => `${line([point])}h0`).join('');

export const outlinePath = (shape: TileShape): string => polygonPath(shapeVertices(shape));

/** The strands that a definition's motif makes, in the tile frame. Nothing for an inferred one, which has none by itself. */
export const motifPath = (def: TileDef): string => (isDrawn(def) ? strandsPath(generateStrands(def)) : '');

/** For the transform attribute of SVG and the transform property of CSS. */
export const matrix = ({ a, b, c, d, e, f }: Affine<Space, Space>): string =>
  `matrix(${a},${b},${c},${d},${e},${f})`;
