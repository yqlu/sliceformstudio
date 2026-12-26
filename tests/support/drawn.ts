import { defined } from '../../src/core/brand.ts';
import { isFilled, polygonArea, signedArea } from '../../src/core/geometry/polygon.ts';
import { distanceToSegment } from '../../src/core/geometry/segment.ts';
import type { Point } from '../../src/core/geometry/space.ts';
import { distance } from '../../src/core/geometry/vector.ts';
import type { Design } from '../../src/core/model/design.ts';
import { type Polyline, type Region, subtract } from '../../src/core/trace/clipper.ts';
import type { Side, StripPieces } from '../../src/core/trace/gaps.ts';
import { halfWidthFor } from '../../src/core/trace/outline.ts';
import type { StripOutline } from '../../src/core/trace/strip.ts';

type At = Point<'group'>;

export const withWidth = (design: Design, thickness: number): Design => ({
  ...design,
  settings: { ...design.settings, thickness },
});

/** Finds the strips that are drawn at a point. */
export function lookAt(outlines: readonly StripOutline[]): (at: At) => readonly number[] {
  const size = 20;
  const cells = new Map<string, Set<number>>();
  outlines.forEach((outline, strip) => {
    for (const polygon of outline) {
      const [xs, ys] = [polygon.map(({ x }) => x / size), polygon.map(({ y }) => y / size)];
      for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x += 1) {
        for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y += 1) {
          const key = `${x} ${y}`;
          const there = cells.get(key) ?? new Set();
          cells.set(key, there.add(strip));
        }
      }
    }
  });
  return (at) =>
    [...(cells.get(`${Math.floor(at.x / size)} ${Math.floor(at.y / size)}`) ?? [])].filter((strip) =>
      isFilled(defined(outlines[strip], 'outline'), at),
    );
}

/** The middle lines of a strip, with a gap where it jumps. */
export function middleOf({ sides }: StripPieces, strip: number): readonly Polyline[] {
  const lines: At[][] = [];
  let last: Side | undefined;
  for (const side of defined(sides[strip], 'strip')) {
    const line = lineOf(side);
    if (last?.onward === side) lines.at(-1)?.push(...line.slice(1));
    else lines.push([...line]);
    last = side;
  }
  return lines;
}

export const lineOf = ({ edges }: Side): Polyline =>
  edges.flatMap(({ from, to }, i) => (from === to ? [] : [...(i === 0 ? [from] : []), to]));

/** How far outlines get from the middle lines of their strips, in halves of a width. A straight strip has 1. */
export function reachOf(pieces: StripPieces, outlines: readonly StripOutline[], thickness: number): number {
  const far = outlines.map((outline, strip) => {
    const middle = middleOf(pieces, strip).flatMap((line) =>
      line.slice(1).map((to, i) => [defined(line[i], 'point'), to] as const),
    );
    return Math.max(
      0,
      ...outline.flat().map((at) => Math.min(...middle.map((part) => distanceToSegment(at, part)))),
    );
  });
  return Math.max(0, ...far) / halfWidthFor(thickness);
}

const areaOf = (region: Region): number => region.reduce((sum, polygon) => sum + signedArea(polygon), 0);

/** px², without polygons that are thinner than twice `thin` px on average. Drawings that share a border differ by such slivers. */
export const thickArea = (region: Region, thin: number): number =>
  areaOf(
    region.filter((polygon) => {
      const around = polygon.reduce(
        (sum, at, i) => sum + distance(at, defined(polygon.at(i - 1), 'point')),
        0,
      );
      return polygonArea(polygon) > thin * around;
    }),
  );

/**
 * Where a strip changes at once while the width grows from the first to the last of `widths`. Between two of them, borders only
 * move a little. If more than that has changed, this looks for the width where it happens, and whether it does at once there.
 */
export function jumpsOf(
  draw: (width: number) => readonly StripOutline[],
  widths: readonly number[],
): readonly string[] {
  const change = (one: Region, other: Region, thin: number): number =>
    thickArea(subtract(one, other), thin) + thickArea(subtract(other, one), thin);
  return widths.slice(1).flatMap((width, i) => {
    const before = defined(widths[i], 'width');
    // The widths in between are the same for all strips.
    const drawn = new Map<number, readonly StripOutline[]>();
    const drawAt = (w: number) => {
      const known = drawn.get(w) ?? draw(w);
      drawn.set(w, known);
      return known;
    };
    const [first, last] = [drawAt(before), drawAt(width)];
    return first.flatMap((outline, strip) => {
      const at = (w: number) => defined(drawAt(w)[strip], 'outline');
      if (change(outline, defined(last[strip], 'outline'), (width - before) * 0.4) < 1) return [];
      let [from, to] = [before, width];
      while (to - from > 1e-4) {
        const middle = (from + to) / 2;
        if (change(at(from), at(middle), 0) > change(at(middle), at(to), 0)) to = middle;
        else from = middle;
      }
      const changed = change(at(from), at(to), 0.01);
      return changed > 0.5 ? [`strip ${strip} at ${to.toFixed(3)} px: ${changed.toFixed(1)} px²`] : [];
    });
  });
}

/** From one number to another one. */
export const steps = (from: number, to: number, by: number): readonly number[] =>
  Array.from({ length: Math.round((to - from) / by) + 1 }, (_, i) => from + i * by);
