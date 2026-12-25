import { describe, expect, test } from 'vitest';
import { defined, degrees, edgeIndex, tileDefId } from '../../src/core/brand.ts';
import { apply } from '../../src/core/geometry/space.ts';
import { add, scale, subtract } from '../../src/core/geometry/vector.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import type { CustomTemplate, TileDef, TileShape } from '../../src/core/model/tile.ts';
import { followStrands } from '../../src/core/optimize/follow.ts';
import { leaving } from '../../src/core/optimize/repulsion.ts';
import { readVariable, writeVariable } from '../../src/core/optimize/variables.ts';
import { templateFrame } from '../../src/core/pattern/customTemplate.ts';
import { generateStrands } from '../../src/core/pattern/generate.ts';
import { MOTIF_PARAMETERS } from '../../src/core/pattern/parameters.ts';
import { openCorpus } from '../support/compare.ts';
import { legacyEdgePenalty, penaltyOfDrawnCorners } from '../support/legacyOptimizer.ts';
import { farthestOutside } from '../support/optimize.ts';
import { DESIGNS } from '../support/recordings.ts';

const palette = DESIGNS.flatMap((name) =>
  openCorpus(name).design.palette.map((def, i) => ({ name: `${name} ${i}`, def })),
);

const custom = (shape: TileShape, template: Partial<CustomTemplate>): TileDef => ({
  id: tileDefId('tile'),
  shape,
  motif: {
    kind: 'custom',
    templates: [
      {
        edges: { kind: 'every', interval: 1, start: 0, span: 1 },
        startOffset: 0,
        endOffset: 0,
        symmetry: 'mirrorExtend',
        controlPoints: [],
        ...template,
      },
    ],
  },
});

describe('the penalty for leaving the tile', () => {
  test('is that of the legacy app, except where extended rays meet', () => {
    let different = 0;
    for (const { name, def } of palette) {
      const [now, legacy] = [leaving(def), legacyEdgePenalty(def)];
      const expected = penaltyOfDrawnCorners(def);
      expect(Math.abs(now - expected), name).toBeLessThan(1e-3 * Math.max(1, expected));
      if (Math.abs(now - legacy) > 1e-3 * Math.max(1, legacy)) different += 1;
    }
    expect(different).toBeGreaterThan(5);
  });

  test('ignores how far along its ray the last control point is', () => {
    let moved = 0;
    for (const { name, def } of palette) {
      if (def.motif.kind !== 'custom') continue;
      def.motif.templates.forEach((template, i) => {
        const last = template.controlPoints.length - 1;
        if (template.symmetry !== 'mirrorExtend' || last < 0) return;
        const frame = templateFrame(def.shape, template);
        const at = (point: number) => apply(frame, template.controlPoints[point] ?? { x: 0, y: 0 });
        const further = add(at(last - 1), scale(subtract(at(last), at(last - 1)), 5));
        const variable = { kind: 'controlPoint', def: def.id, template: i, point: last } as const;
        const after = writeVariable(def, variable, [further.x, further.y]);
        expect(leaving(after), name).toBeCloseTo(leaving(def), 1);
        if (legacyEdgePenalty(after) > legacyEdgePenalty(def) + 10) moved += 1;
      });
    }
    expect(moved).toBeGreaterThan(20);
  });

  test('sees that rays meet outside, even if the control point is inside', () => {
    // A little steeper than the diagonal that both rays end on.
    const inside = custom({ kind: 'regular', sides: 4 }, { controlPoints: [{ x: -0.1, y: 0.12 }] });
    expect(legacyEdgePenalty(inside)).toBe(0);
    const [corner] = defined(generateStrands(inside)[0], 'strand').vertices.slice(1);
    expect(Math.abs(defined(corner, 'corner').x)).toBeGreaterThan(25);
    expect(farthestOutside(inside)).toBeGreaterThan(10);
    expect(leaving(inside)).toBeGreaterThan(400);
  });

  test('sees a straight strand that leaves the tile across a notch', () => {
    const chevron: TileShape = {
      kind: 'measured',
      vertices: [
        { x: 0, y: -50 },
        { x: 50, y: 50 },
        { x: 0, y: 10 },
        { x: -50, y: 50 },
      ],
    };
    const strand = (start: number, end: number) =>
      custom(chevron, {
        edges: {
          kind: 'manual',
          pairs: [{ start: edgeIndex(start, 4), end: edgeIndex(end, 4), flipped: false }],
        },
      });
    expect(shapeEdges(chevron).length).toBe(4);
    expect(leaving(strand(1, 2))).toBeCloseTo(farthestOutside(strand(1, 2)) ** 2, 1);
    expect(leaving(strand(1, 2))).toBeGreaterThan(200);
    // Past the notch, on the inside.
    expect(leaving(strand(0, 3))).toBe(0);
  });

  test('is not needed for the other motifs, which stay inside at every angle of their slider', () => {
    for (const { name, def } of palette) {
      const { motif, shape } = def;
      if (!('angle' in motif)) continue;
      const { min, max } = MOTIF_PARAMETERS[motif.kind](shapeEdges(shape).length).angle;
      for (let angle = min + 1; angle < max; angle += 4) {
        const after: TileDef = { ...def, motif: { ...motif, angle: degrees(angle) } };
        if (!followStrands(def, after)) continue;
        expect(readVariable(after, { kind: 'motifAngle', def: def.id })).toEqual([angle]);
        expect(farthestOutside(after), `${name} at ${angle}`).toBeLessThan(1e-3);
      }
    }
  });
});
