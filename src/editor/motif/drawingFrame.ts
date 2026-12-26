import {
  type Affine,
  apply,
  compose,
  type Point,
  rotation,
  scaling,
  translation,
} from '../../core/geometry/space.ts';
import { shapeVertices } from '../../core/model/shape.ts';
import type { TileDef } from '../../core/model/tile.ts';
import { uprightTurn } from '../../core/model/upright.ts';
import { type Box, boxAround } from '../drawing/box.ts';

/** px. The origin of the drawing is in the middle of it. */
export interface DrawingSize {
  readonly width: number;
  readonly height: number;
}

/** px around the tile, for the numbers of its edges and for control points beside it. */
const MARGIN = 28;
/** px that a control point keeps from the border, so that it can be grabbed. */
const INSET = 10;
const MAX_SCALE = 4;

/**
 * Puts the tile into the middle, turned as in the palette. `points` are control points. If one of them is too far out to be
 * seen, everything gets smaller until it can.
 */
export function drawingFrame(
  def: TileDef,
  points: readonly Point<'tile'>[],
  size: DrawingSize,
): Affine<'tile', 'screen'> {
  const turned = rotation<'tile', 'canvas'>(uprightTurn(def));
  const corners = shapeVertices(def.shape).map((corner) => apply(turned, corner));
  const frame = compose(fitted(boxAround(corners), size, MARGIN), turned);
  if (points.every((point) => isInView(apply(frame, point), size))) return frame;
  const all = [...corners, ...points.map((point) => apply(turned, point))];
  return compose(fitted(boxAround(all), size, INSET), turned);
}

function fitted(box: Box | null, { width, height }: DrawingSize, margin: number): Affine<'canvas', 'screen'> {
  if (!box) return scaling(1);
  const scale = Math.min(
    MAX_SCALE,
    Math.max(1, width - 2 * margin) / (box.right - box.left),
    Math.max(1, height - 2 * margin) / (box.bottom - box.top),
  );
  const middle = translation<'canvas'>(-(box.left + box.right) / 2, -(box.top + box.bottom) / 2);
  return compose(scaling<'canvas', 'screen'>(scale), middle);
}

/** The nearest place where a control point can still be grabbed. */
export function keptInView({ x, y }: Point<'screen'>, { width, height }: DrawingSize): Point<'screen'> {
  const [right, bottom] = [width / 2 - INSET, height / 2 - INSET];
  return { x: Math.max(-right, Math.min(right, x)), y: Math.max(-bottom, Math.min(bottom, y)) };
}

function isInView(point: Point<'screen'>, size: DrawingSize): boolean {
  const { x, y } = keptInView(point, size);
  // Points are moved right to the limit, and then there are rounding errors.
  return Math.abs(x - point.x) < 0.01 && Math.abs(y - point.y) < 0.01;
}
