import { expect } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import type { Affine, Space } from '../../src/core/geometry/space.ts';
import type { Design } from '../../src/core/model/design.ts';
import { type Strand, stopsOf, strandLengths } from '../../src/core/pattern/strand.ts';
import { importMeasured, importSlfm, type MeasuredImport } from '../../src/core/slfm/importSlfm.ts';
import type { StripLengths } from '../../src/core/trace/strip.ts';
import {
  corpusText,
  type RecordedAffine,
  type RecordedEnd,
  type RecordedStrand,
  type XY,
} from './recordings.ts';

/** px. Recordings are rounded to 6 decimals. */
export const LENGTH_TOLERANCE = 1e-4;

export function idSource(prefix = 'id'): () => string {
  let next = 0;
  return () => `${prefix}${next++}`;
}

/** Opens a file with the positions and strands that it contains, which is what recordings are compared with. */
export function openText(text: string): MeasuredImport {
  const opened = importMeasured(text, idSource());
  if (!opened.ok) throw new Error(`Could not open the file: ${JSON.stringify(opened.error)}`);
  return opened.value;
}
export const openCorpus = (name: string): MeasuredImport => openText(corpusText(name));

/** Opens a file as the app does, with exact positions where that is possible. */
export function openExactText(text: string): Design {
  const opened = importSlfm(text, idSource());
  if (!opened.ok) throw new Error(`Could not open the file: ${JSON.stringify(opened.error)}`);
  return opened.value;
}
export const openExact = (name: string): Design => openExactText(corpusText(name));

/** Fails with `where` in the message, which matters when a test loops over thousands of values. */
export function expectNear(actual: number, wanted: number, tolerance: number, where: string): void {
  if (!(Math.abs(actual - wanted) <= tolerance)) {
    expect.fail(`${where}: got ${actual}, recorded ${wanted}, tolerance ${tolerance}`);
  }
}
export function expectSame(actual: unknown, wanted: unknown, where: string): void {
  if (!Object.is(actual, wanted)) expect.fail(`${where}: got ${String(actual)}, recorded ${String(wanted)}`);
}
export function expectPoint(
  actual: { readonly x: number; readonly y: number },
  wanted: XY,
  tolerance: number,
  where: string,
): void {
  expectNear(actual.x, wanted[0], tolerance, `${where} x`);
  expectNear(actual.y, wanted[1], tolerance, `${where} y`);
}
export function expectAffine<A extends Space, B extends Space>(
  actual: Affine<A, B>,
  wanted: RecordedAffine,
  tolerance: number,
  where: string,
): void {
  (['a', 'b', 'c', 'd', 'e', 'f'] as const).forEach((key, i) => {
    expectNear(actual[key], defined(wanted[i], key), tolerance, `${where} ${key}`);
  });
}
export function expectLengths(
  actual: StripLengths,
  wanted: StripLengths,
  tolerance: number,
  where: string,
): void {
  expectSame(actual.length, wanted.length, `${where} creases`);
  actual.forEach((segment, i) => {
    const other = defined(wanted[i], 'segment');
    expectSame(segment.length, other.length, `${where} slits in segment ${i}`);
    segment.forEach((length, j) => {
      expectNear(length, defined(other[j], 'length'), tolerance, `${where} length ${i}.${j}`);
    });
  });
}

/** Everything about a strand, in the recorded order and direction. `edgeCount` separates crop lines. */
export function expectStrand(actual: Strand, wanted: RecordedStrand, edgeCount: number, where: string): void {
  const expectEnd = (end: Strand['start'], other: RecordedEnd, which: string) => {
    expectSame(end.edge, other.edge < edgeCount ? other.edge : null, `${where} ${which} edge`);
    expectNear(end.proportion, other.proportion, 1e-5, `${where} ${which} proportion`);
    expectNear(end.angle, other.angle, 1e-5, `${where} ${which} angle`);
    expectPoint(end.point, other.point, LENGTH_TOLERANCE, `${where} ${which}`);
    expectSame(end.crosses, other.crosses, `${where} ${which} crosses`);
  };
  expectEnd(actual.start, wanted.start, 'start');
  expectEnd(actual.end, wanted.end, 'end');
  expectSame(actual.vertices.length, wanted.corners.length + 2, `${where} vertex count`);
  wanted.corners.forEach((corner, i) => {
    expectPoint(defined(actual.vertices[i + 1], 'corner'), corner, LENGTH_TOLERANCE, `${where} corner ${i}`);
  });
  expectSame(actual.crossings.length, wanted.crossings.length, `${where} crossing count`);
  wanted.crossings.forEach((crossing, i) => {
    const mine = defined(actual.crossings[i], 'crossing');
    expectPoint(mine.point, crossing.point, LENGTH_TOLERANCE, `${where} crossing ${i}`);
    expectSame(mine.segment, crossing.segment, `${where} crossing ${i} segment`);
    expectSame(mine.other, crossing.other, `${where} crossing ${i} other strand`);
  });
  const stops = stopsOf(actual);
  expectSame(stops.length, wanted.stops.length, `${where} stop count`);
  wanted.stops.forEach(([x, y, crossing], i) => {
    const stop = defined(stops[i], 'stop');
    expectPoint(stop.point, [x, y], LENGTH_TOLERANCE, `${where} stop ${i}`);
    expectSame(stop.crossing, crossing === 1, `${where} stop ${i} crossing`);
  });
  expectLengths(strandLengths(actual), wanted.lengths, LENGTH_TOLERANCE, where);
  expectSame(actual.template ?? null, wanted.template, `${where} template`);
}
