// Whoever opens a model in another program wants bodies that this can work with: closed, with all faces to the outside.
import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import type { Design } from '../../src/core/model/design.ts';
import { type PaperStrip, paperOf } from '../../src/core/paper/paperStrips.ts';
import { runsOf, slitFor } from '../../src/core/paper/shape.ts';
import { type Solid, solidOf } from '../../src/core/paper/solid.ts';
import { traceDesign } from '../../src/core/trace/traceDesign.ts';
import { openExact } from '../support/compare.ts';
import { randomDesign } from '../support/randomDesign.ts';
import { DESIGNS } from '../support/recordings.ts';

const [THICKNESS, HEIGHT] = [0.42, 18];
const paperIn = (design: Design) => paperOf(design, traceDesign(design));
const solidIn = (strip: PaperStrip, slit: number, lift = 0): Solid =>
  solidOf(strip, { thickness: THICKNESS, slit, height: HEIGHT, lift });

/** Edges that don't have one face on each side, or two that look the same way around. */
function openEdges({ faces }: Solid): readonly string[] {
  const edges = new Map<string, number>();
  for (const face of faces) {
    face.forEach((from, i) => {
      const to = face[(i + 1) % face.length] ?? Number.NaN;
      const [name, step] = from < to ? [`${from} ${to}`, 1] : [`${to} ${from}`, 1000];
      edges.set(name, (edges.get(name) ?? 0) + step);
    });
  }
  return [...edges].filter(([, count]) => count !== 1001).map(([name]) => name);
}
/** More than 0 if its faces look to the outside. */
function volumeOf({ corners, faces }: Solid): number {
  const at = (corner: number | undefined) =>
    corners[corner ?? -1] ?? ([Number.NaN, Number.NaN, Number.NaN] as const);
  return faces.reduce(
    (sum, [first, ...others]) =>
      others.slice(1).reduce((ofFace, _, i) => {
        const [a, b, c] = [at(first), at(others[i]), at(others[i + 1])];
        const [x, y, z] = [b[1] * c[2] - b[2] * c[1], b[2] * c[0] - b[0] * c[2], b[0] * c[1] - b[1] * c[0]];
        return ofFace + (a[0] * x + a[1] * y + a[2] * z) / 6;
      }, sum),
    0,
  );
}
/** That of the paper: as long as the strip, without half of the height at each slit. */
function paperVolume(strip: PaperStrip, slit: number): number {
  const lengths = runsOf(strip).map(({ nodes, closed }) => {
    const length = nodes.reduce((sum, { x, y }, i) => {
      const before = nodes[i - 1] ?? (closed ? nodes.at(-1) : undefined);
      return before ? sum + Math.hypot(x - before.x, y - before.y) : sum;
    }, 0);
    return length - (nodes.filter(({ cut }) => cut).length * slit) / 2;
  });
  return THICKNESS * HEIGHT * lengths.reduce((sum, length) => sum + length, 0);
}

test.each(DESIGNS)('each strip of %s is a closed body, and as much paper as it takes', (name) => {
  const paper = paperIn(openExact(name));
  const slit = slitFor(paper, THICKNESS);
  paper.forEach((strip, i) => {
    const solid = solidIn(strip, slit);
    expect(openEdges(solid), `strip ${i}`).toEqual([]);
    expect(Math.abs(volumeOf(solid) / paperVolume(strip, slit) - 1), `strip ${i}`).toBeLessThan(0.02);
  });
});

test('any strip is a closed body with faces that have an area', async () => {
  await fc.assert(
    fc.property(randomDesign, ({ design }) => {
      const paper = paperIn(design);
      const slit = slitFor(paper, THICKNESS);
      for (const strip of paper) {
        const solid = solidIn(strip, slit);
        expect(openEdges(solid)).toEqual([]);
        expect(solid.faces.flat().every((corner) => corner in solid.corners)).toBe(true);
        expect(new Set(solid.faces.flat()).size).toBe(solid.corners.length);
      }
    }),
    { numRuns: 200 },
  );
});

test('it stands on the table, or as high above it as it is lifted', () => {
  const paper = paperIn(openExact('starter/hexagons'));
  const [strip] = paper;
  if (!strip) throw new Error('There are no strips');
  const heightsOf = (lift: number) => {
    const heights = solidIn(strip, slitFor(paper, THICKNESS), lift).corners.map(([, , z]) => z);
    return [Math.min(...heights), Math.max(...heights)];
  };
  expect(heightsOf(0)).toEqual([0, HEIGHT]);
  expect(heightsOf(45)).toEqual([45, 45 + HEIGHT]);
});
