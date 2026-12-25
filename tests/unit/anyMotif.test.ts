import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined, degrees, edgeIndex, type TileDefId } from '../../src/core/brand.ts';
import type { Point } from '../../src/core/geometry/space.ts';
import type { Design } from '../../src/core/model/design.ts';
import { isRegular, shapeEdges } from '../../src/core/model/shape.ts';
import type { CustomTemplate, Motif, TileShape } from '../../src/core/model/tile.ts';
import { validateDesign } from '../../src/core/model/validate.ts';
import { generateStrands } from '../../src/core/pattern/generate.ts';
import { MOTIF_PARAMETERS } from '../../src/core/pattern/parameters.ts';
import { cutTemplate } from '../../src/core/trace/cutTemplate.ts';
import { outlineStrips } from '../../src/core/trace/outline.ts';
import { PointSet } from '../../src/core/trace/overUnder.ts';
import type { TracedGroup } from '../../src/core/trace/strip.ts';
import type { StrandTable } from '../../src/core/trace/traceGroup.ts';
import { mustRun } from '../support/commands.ts';
import { idSource, openCorpus } from '../support/compare.ts';
import { traceAll } from '../support/trace.ts';

const generatedStrands = (design: Design): StrandTable =>
  new Map(design.palette.map((def) => [def.id, generateStrands(def)]));

function draw(design: Design, motifs: readonly { readonly def: TileDefId; readonly motif: Motif }[]) {
  const newId = idSource('new');
  let drawn = mustRun(design, { kind: 'setMotifs', motifs }, newId);
  if (motifs.some(({ motif }) => motif.kind === 'infer'))
    drawn = mustRun(drawn, { kind: 'inferMotifs' }, newId);
  return { design: drawn, traced: traceAll(drawn, generatedStrands(drawn)) };
}

/** Any motif that the pattern editor could make for a tile, whether or not it could be confirmed. */
function motifFor(shape: TileShape): fc.Arbitrary<Motif> {
  const sides = shapeEdges(shape).length;
  const between = (min: number, max: number) =>
    fc.oneof(fc.constantFrom(min, max, (min + max) / 2), fc.double({ min, max, noNaN: true }));
  const edge = fc.nat(sides - 1).map((i) => edgeIndex(i, sides));
  const template: fc.Arbitrary<CustomTemplate> = fc.record({
    edges: fc.oneof(
      fc.record({
        kind: fc.constant('every' as const),
        interval: fc.integer({ min: 1, max: 3 }),
        start: fc.nat(sides),
        span: fc.integer({ min: 1, max: sides }),
      }),
      fc.record({
        kind: fc.constant('manual' as const),
        pairs: fc.array(fc.record({ start: edge, end: edge, flipped: fc.boolean() }), { maxLength: 4 }),
      }),
    ),
    startOffset: between(-0.5, 0.5),
    endOffset: between(-0.5, 0.5),
    symmetry: fc.constantFrom('mirrorExtend', 'mirrorTruncate', 'none'),
    controlPoints: fc.array(fc.record({ x: between(-1, 1), y: between(0, 1) }), { maxLength: 4 }),
  });
  const regularOnly = (['star', 'rosette', 'extendedRosette'] as const).map((kind) => {
    const { angle, depth } = MOTIF_PARAMETERS[kind](sides);
    return fc.record({
      kind: fc.constant(kind),
      angle: between(angle.min, angle.max).map(degrees),
      depth: fc.integer({ min: depth.min, max: depth.max }),
    });
  });
  return fc.oneof(
    fc.record({
      kind: fc.constant('hankin' as const),
      angle: between(0, 90).map(degrees),
      offset: between(-0.5, 0.5),
    }),
    fc.record({
      kind: fc.constant('custom' as const),
      templates: fc.array(template, { minLength: 1, maxLength: 2 }),
    }),
    fc.constant({ kind: 'infer' as const }),
    ...(isRegular(shape) ? regularOnly : []),
  );
}

const isFinitePoint = ({ x, y }: Point<'group'>) => Number.isFinite(x) && Number.isFinite(y);

function expectEveryStrandOnce({ strips, strands }: TracedGroup): void {
  const used = strips.flatMap(({ path }) => path.map(({ strand }) => `${strand.tile}/${strand.strand}`));
  const all = [...strands].flatMap(([tile, own]) => own.map((_, strand) => `${tile}/${strand}`));
  expect(used.sort()).toEqual(all.sort());
}

describe('whatever motifs the tiles have', () => {
  test.each([
    'starter/squares',
    'starter/6434',
    'starter/kitesdarts',
    'gallery/foliage',
    'old/bourgoin31_infer',
  ])('%s can be traced, outlined and cut', async (name) => {
    const { design } = openCorpus(name);
    const motifs = fc.tuple(
      ...design.palette.map(({ id, shape }) => motifFor(shape).map((motif) => ({ def: id, motif }))),
    );
    await fc.assert(
      fc.property(motifs, (all) => {
        const { design: drawn, traced } = draw(design, all);
        expect(validateDesign(drawn)).toEqual([]);
        for (const group of traced) {
          expectEveryStrandOnce(group);
          const lengths = group.strips.map((strip) => strip.lengths);
          expect(lengths.flat(2).every((length) => length > -1e-6 && Number.isFinite(length))).toBe(true);
          expect(cutTemplate(lengths, drawn.settings).length).toBeGreaterThanOrEqual(lengths.length);
          const outlines = outlineStrips(drawn, group);
          expect(outlines).toHaveLength(group.strips.length);
          expect(outlines.flat(2).every(isFinitePoint)).toBe(true);
        }
      }),
      { numRuns: 12, seed: 1 },
    );
  });
});

describe('mirrored rays that are parallel, so that they meet absurdly far away', () => {
  test('don’t stop a design from being traced and outlined', () => {
    const { design } = openCorpus('starter/squares');
    const template: CustomTemplate = {
      edges: { kind: 'every', interval: 1, start: 0, span: 1 },
      startOffset: 0,
      endOffset: 0,
      symmetry: 'mirrorExtend',
      controlPoints: [{ x: -0.3, y: 0.3 }],
    };
    const def = defined(design.palette[0], 'definition').id;
    const { design: drawn, traced } = draw(design, [
      { def, motif: { kind: 'custom', templates: [template] } },
    ]);
    const [group] = traced;
    const vertices = [...defined(group, 'group').strands.values()]
      .flat()
      .flatMap((strand) => strand.vertices);
    expect(Math.max(...vertices.map(({ x, y }) => Math.hypot(x, y)))).toBeGreaterThan(1e12);
    // Clipper opens a browser dialog for coordinates that are too large for it.
    expect(outlineStrips(drawn, defined(group, 'group')).flat(2).every(isFinitePoint)).toBe(true);
  });

  test('can be crossings that are looked up by their place', () => {
    // So far out, x + 1 is the same number as x.
    const points = new PointSet();
    points.add([{ x: 1e17, y: -1e17 }]);
    expect(points.has({ x: 1e17, y: -1e17 })).toBe(true);
    expect(points.has({ x: 1e300, y: 0 })).toBe(false);
  });
});
