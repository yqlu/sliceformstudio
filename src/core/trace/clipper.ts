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
export const MITER_LIMIT = 10;

/**
 * Units. With larger numbers the library loses track of what it cuts, and then opens a browser dialog. The sliders don't lead
 * anywhere near this, but a file can hold any number. Such drawings get a coarser grid.
 */
const FARTHEST = 1e11;

const scaleFor = (...regions: readonly Region[]): number => {
  let farthest = 1;
  for (const region of regions) {
    for (const polygon of region) {
      for (const { x, y } of polygon) farthest = Math.max(farthest, Math.abs(x), Math.abs(y));
    }
  }
  return Math.min(SCALE, FARTHEST / Math.min(farthest, 1e300));
};

const toUnits = (lines: Region, scale: number): Paths =>
  lines.map((line) => line.map(({ x, y }) => ({ X: Math.floor(x * scale), Y: Math.floor(y * scale) })));

const fromUnits = (paths: Paths, scale: number): Region =>
  paths.map((path) => path.map(({ X, Y }) => ({ x: roundTo(X / scale, 5), y: roundTo(Y / scale, 5) })));

/** The area within `halfWidth` of a line, with mitred corners and straight ends. */
export function widen(lines: readonly Polyline[], halfWidth: number): Region {
  const { ClipperOffset, JoinType, EndType } = ClipperLib;
  const scale = scaleFor(lines);
  const offset = new ClipperOffset(MITER_LIMIT);
  offset.AddPaths(toUnits(lines, scale), JoinType.jtMiter, EndType.etOpenButt);
  const solution: Paths = [];
  offset.Execute(solution, halfWidth * scale);
  return fromUnits(solution, scale);
}

export const subtract = (from: Region, cut: Region): Region =>
  combine(from, cut, ClipperLib.ClipType.ctDifference);
export const intersect = (a: Region, b: Region): Region => combine(a, b, ClipperLib.ClipType.ctIntersection);
export const union = (a: Region, b: Region): Region => combine(a, b, ClipperLib.ClipType.ctUnion);
/** What outlines go round in the positive direction, without what they go round the other way. */
export const goneRound = (region: Region): Region =>
  combine(region, [], ClipperLib.ClipType.ctUnion, ClipperLib.PolyFillType.pftPositive);

function combine(
  subject: Region,
  clip: Region,
  operation: number,
  fill = ClipperLib.PolyFillType.pftNonZero,
): Region {
  const { Clipper, PolyType } = ClipperLib;
  const scale = scaleFor(subject, clip);
  const clipper = new Clipper();
  clipper.AddPaths(toUnits(subject, scale), PolyType.ptSubject, true);
  clipper.AddPaths(toUnits(clip, scale), PolyType.ptClip, true);
  const solution: Paths = [];
  clipper.Execute(operation, solution, fill, fill);
  return fromUnits(solution, scale);
}
