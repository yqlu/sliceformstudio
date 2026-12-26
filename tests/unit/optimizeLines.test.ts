import { describe, expect, test } from 'vitest';
import { defined, degrees } from '../../src/core/brand.ts';
import { distanceToSegment } from '../../src/core/geometry/segment.ts';
import { distance, midpoint } from '../../src/core/geometry/vector.ts';
import type { Design } from '../../src/core/model/design.ts';
import { allTiles, indexDesign, type PlacedTile } from '../../src/core/model/designIndex.ts';
import { type DrawnDef, isDrawn, type TileDef } from '../../src/core/model/tile.ts';
import { withMotifs } from '../../src/core/optimize/adjust.ts';
import type { SegmentRef } from '../../src/core/optimize/constraint.ts';
import { followPart } from '../../src/core/optimize/follow.ts';
import { endsOf, linesOf, nearestLine, placesFor, withEndAt } from '../../src/core/optimize/lines.ts';
import { lineIn, type PickedLine } from '../../src/core/optimize/relation.ts';
import { openCorpus } from '../support/compare.ts';
import { strandStops } from '../support/drawn.ts';
import { DESIGNS } from '../support/recordings.ts';

const EXAMPLE = openCorpus('extra/optimize_example').design;
const drawn = (def: TileDef | undefined): DrawnDef => {
  if (!def || !isDrawn(def)) throw new Error('A tile with a motif was expected');
  return def;
};

describe('the lines of a tile', () => {
  test('are as many as the old app offered', () => {
    const tiles = allTiles(indexDesign(EXAMPLE));
    expect(tiles.flatMap(({ def }) => linesOf(drawn(def))).length).toBe(412);
  });

  test('go from corner to corner and cover every strand once', () => {
    for (const name of DESIGNS) {
      for (const def of openCorpus(name).design.palette.filter(isDrawn)) {
        const lines = linesOf(def);
        strandStops(def).forEach(({ stops }, strand) => {
          const own = lines.filter((line) => line.strand === strand);
          expect(own.map(({ from }) => from)).toEqual([0, ...own.slice(0, -1).map(({ to }) => to)]);
          expect(own.at(-1)?.to).toBe(stops.length - 1);
          for (const { from, to } of own) {
            expect(stops.slice(from + 1, to).every(({ crossing }) => crossing)).toBe(true);
          }
        });
      }
    }
  });

  test('are found by a place on them or near them, and the nearest one counts', () => {
    const def = drawn(EXAMPLE.palette[0]);
    for (const line of linesOf(def)) {
      const at = midpoint(endsOf(def, line));
      const found = nearestLine(def, at, 5);
      expect(found?.far).toBeLessThan(1e-6);
      // Another strand can cross right there.
      expect(distanceToSegment(at, endsOf(def, defined(found, 'line').line))).toBeLessThan(1e-6);
    }
    expect(nearestLine(def, { x: 1000, y: 0 }, 5)).toBeNull();
  });

  test('can get shorter from crossing to crossing, and as long as before again', () => {
    const def = drawn(EXAMPLE.palette[0]);
    const whole = defined(
      linesOf(def).find(({ from, to }) => to - from > 2),
      'line with crossings',
    );
    const places = placesFor(def, whole, 'to');
    expect(places.length).toBe(whole.to - whole.from);
    const shortest = withEndAt(def, whole, 'to', endsOf(def, whole)[0]);
    expect(shortest).toEqual({ ...whole, to: whole.from + 1 });
    // The other end stays between the same corners, but not past this one.
    expect(placesFor(def, shortest, 'from').length).toBe(1);
    expect(withEndAt(def, shortest, 'to', endsOf(def, whole)[1])).toEqual(whole);
  });
});

describe('a picked line', () => {
  const hankin = openCorpus('gallery/girih_i').design;
  const tileWith = (design: Design, kind: string): PlacedTile =>
    defined(
      allTiles(indexDesign(design)).find(
        ({ def }) => def.motif.kind === kind && linesOf(drawn(def)).length > 0,
      ),
      kind,
    );
  const pick = (placed: PlacedTile, at = 0): PickedLine => {
    const def = drawn(placed.def);
    const { strand, from, to } = defined(linesOf(def)[at], 'line');
    return { segment: { strand: { tile: placed.id, strand }, from, to }, def };
  };

  test('is found again after a motif was changed, and after that was undone', () => {
    const placed = tileWith(hankin, 'hankin');
    const { def } = placed;
    if (def.motif.kind !== 'hankin') throw new Error('Expected a Hankin motif');
    const line = pick(placed);
    const startOf = (tile: DrawnDef, { strand: { strand }, from, to }: SegmentRef) =>
      endsOf(tile, { strand, from, to })[0];
    let found = 0;
    for (let angle = 10; angle < 85; angle += 5) {
      const design = withMotifs(hankin, [{ def: def.id, motif: { ...def.motif, angle: degrees(angle) } }]);
      const now = lineIn(indexDesign(design), line);
      if (!now) continue;
      found += 1;
      const after = drawn(design.palette.find(({ id }) => id === def.id));
      // It still begins at the same place on the edge.
      expect(distance(startOf(after, now), startOf(line.def, line.segment))).toBeLessThan(0.1);
    }
    expect(found).toBeGreaterThan(10);
    expect(lineIn(indexDesign(hankin), line)).toEqual(line.segment);
  });

  test('is gone with its tile, its strand or its corners', () => {
    const placed = tileWith(EXAMPLE, 'custom');
    const line = pick(placed);
    expect(lineIn(indexDesign({ ...EXAMPLE, groups: [] }), line)).toBeNull();
    const none = withMotifs(EXAMPLE, [{ def: placed.def.id, motif: { kind: 'none' } }]);
    expect(lineIn(indexDesign(none), line)).toBeNull();
    const inferred = withMotifs(EXAMPLE, [{ def: placed.def.id, motif: { kind: 'infer' } }]);
    expect(lineIn(indexDesign(inferred), line)).toBeNull();
    const { motif } = placed.def;
    if (motif.kind !== 'custom') throw new Error('Expected a custom motif');
    const straight = motif.templates.map((template) => ({ ...template, controlPoints: [] }));
    const others = withMotifs(EXAMPLE, [{ def: placed.def.id, motif: { ...motif, templates: straight } }]);
    expect(lineIn(indexDesign(others), line)).toBeNull();
  });

  test('that ends at a crossing is gone if that is, and otherwise ends at the same one', () => {
    let [kept, gone] = [0, 0];
    for (const def of DESIGNS.flatMap((name) => openCorpus(name).design.palette)) {
      if (!isDrawn(def) || def.motif.kind !== 'star') continue;
      for (const whole of linesOf(def).filter(({ from, to }) => to - from > 1)) {
        const part = { ...whole, to: whole.from + 1 };
        for (const by of [-10, -3, 3, 10]) {
          const angle = degrees(def.motif.angle + by);
          const after: DrawnDef = { ...def, motif: { ...def.motif, angle } };
          const now = followPart(def, after, part);
          if (!now) {
            gone += 1;
            continue;
          }
          kept += 1;
          expect(strandStops(after)[now.strand]?.stops[now.to]?.crossing).toBe(true);
        }
      }
    }
    expect(kept).toBeGreaterThan(0);
    expect(gone).toBeGreaterThan(0);
  });
});
