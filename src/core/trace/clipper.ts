/// <reference path="./clipper-lib.d.ts" />
import ClipperLib, { type Paths } from 'clipper-lib';
import { roundTo } from '../geometry/numeric.ts';
import type { Point } from '../geometry/space.ts';

export type Polyline = readonly Point<'group'>[];
/** Filled by the non-zero rule. A hole runs the other way round than the polygon it is in. */
export type Region = readonly Polyline[];

/**
 * The library works on whole numbers, so 1 px is this many units. With more, products of two places no longer fit into a
 * plain number for designs of a usual size, and it takes a way that is about twice as slow.
 */
const SCALE = 1e4;
/** Corners sharper than this many half-widths are cut off. */
const MITER_LIMIT = 10;

/**
 * Units. The library takes numbers up to 4.5e15 and opens a browser dialog for larger ones. The sliders don't
 * lead anywhere near this, but a file can hold any number.
 */
const FARTHEST = 1e15;

const toUnit = (px: number): number => Math.max(-FARTHEST, Math.min(FARTHEST, Math.floor(px * SCALE)));

const toUnits = (lines: Region): Paths =>
  lines.map((line) => line.map(({ x, y }) => ({ X: toUnit(x), Y: toUnit(y) })));

const fromUnits = (paths: Paths): Region =>
  paths.map((path) => path.map(({ X, Y }) => ({ x: roundTo(X / SCALE, 5), y: roundTo(Y / SCALE, 5) })));

/** The area within `halfWidth` of a line, with mitred corners and straight ends. */
export function widen(lines: readonly Polyline[], halfWidth: number): Region {
  const { ClipperOffset, JoinType, EndType } = ClipperLib;
  const offset = new ClipperOffset(MITER_LIMIT);
  offset.AddPaths(toUnits(lines), JoinType.jtMiter, EndType.etOpenButt);
  const solution: Paths = [];
  offset.Execute(solution, halfWidth * SCALE);
  return fromUnits(solution);
}

export const subtract = (from: Region, cut: Region): Region =>
  combine(from, cut, ClipperLib.ClipType.ctDifference);
export const intersect = (a: Region, b: Region): Region => combine(a, b, ClipperLib.ClipType.ctIntersection);
export const union = (a: Region, b: Region): Region => combine(a, b, ClipperLib.ClipType.ctUnion);

function combine(subject: Region, clip: Region, operation: number): Region {
  const { Clipper, PolyType, PolyFillType } = ClipperLib;
  const clipper = new Clipper();
  clipper.AddPaths(toUnits(subject), PolyType.ptSubject, true);
  clipper.AddPaths(toUnits(clip), PolyType.ptClip, true);
  const solution: Paths = [];
  clipper.Execute(operation, solution, PolyFillType.pftNonZero, PolyFillType.pftNonZero);
  return fromUnits(solution);
}
