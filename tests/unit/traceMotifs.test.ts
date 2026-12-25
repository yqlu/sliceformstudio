// Strips of motifs that no saved design has, but that anybody can choose with the sliders.
import { describe, expect, test } from 'vitest';
import { defined, degrees } from '../../src/core/brand.ts';
import { isFilled } from '../../src/core/geometry/polygon.ts';
import { apply } from '../../src/core/geometry/space.ts';
import { distance } from '../../src/core/geometry/vector.ts';
import type { Design } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import type { Motif } from '../../src/core/model/tile.ts';
import { MOTIF_PARAMETERS } from '../../src/core/pattern/parameters.ts';
import { outlineStrips } from '../../src/core/trace/outline.ts';
import { traceDesign } from '../../src/core/trace/traceDesign.ts';
import { mustRun } from '../support/commands.ts';
import { idSource, openExact } from '../support/compare.ts';

/** Gives all tiles with this many sides another motif. */
function withMotif(name: string, sides: number, motif: Motif): Design {
  const design = openExact(name);
  const motifs = design.palette
    .filter(({ shape }) => shapeEdges(shape).length === sides)
    .map(({ id }) => ({ def: id, motif }));
  expect(motifs.length).toBeGreaterThan(0);
  return mustRun(design, { kind: 'setMotifs', motifs }, idSource('new'));
}

/** Points in the middle of strands where nothing is drawn. Those next to the end of a strand are left out. */
function holesIn(design: Design): readonly string[] {
  const index = indexDesign(design);
  return traceDesign(design).flatMap((traced) => {
    const outlines = outlineStrips(design, traced);
    return index.tiles(traced.group).flatMap(({ id, toGroup }) =>
      defined(traced.strands.get(id), 'strands').flatMap(({ vertices }) =>
        vertices.slice(1).flatMap((to, i) => {
          const from = defined(vertices[i], 'vertex');
          const steps = Math.floor(distance(from, to) / 1.7);
          return Array.from({ length: Math.max(0, steps - 1) }, (_, k) => {
            const t = (k + 1) / steps;
            return apply(toGroup, { x: from.x + t * (to.x - from.x), y: from.y + t * (to.y - from.y) });
          })
            .filter((at) => !outlines.some((outline) => isFilled(outline, at)))
            .map(({ x, y }) => `${x.toFixed(1)}, ${y.toFixed(1)}`);
        }),
      ),
    );
  });
}

describe('no strip has a hole', () => {
  test.each<[string, string, number, Motif]>([
    // A strip crosses itself right beside a corner.
    ['pentagons in Girih', 'starter/girih', 5, { kind: 'extendedRosette', angle: degrees(77), depth: 3 }],
    ['squares in 6434', 'starter/6434', 4, { kind: 'extendedRosette', angle: degrees(72), depth: 3 }],
    // Two strips cross twice in a row and also touch in between.
    ['squares with a flat rosette', 'starter/squares', 4, { kind: 'rosette', angle: degrees(0), depth: 2 }],
  ])('%s', (_, name, sides, motif) => {
    expect(holesIn(withMotif(name, sides, motif))).toEqual([]);
  });
});

describe('all presets can be drawn at both ends of their sliders', () => {
  test.each<[string, number]>([
    ['starter/squares', 4],
    ['starter/hexagons', 6],
    ['starter/848', 8],
    ['starter/12filler', 12],
  ])('%s', (name, sides) => {
    for (const kind of ['star', 'rosette', 'extendedRosette'] as const) {
      const { angle, depth } = MOTIF_PARAMETERS[kind](sides);
      for (const degreesOf of [angle.min, angle.max]) {
        for (const deep of new Set([depth.min, depth.initial, depth.max])) {
          const design = withMotif(name, sides, { kind, angle: degrees(degreesOf), depth: deep });
          for (const traced of traceDesign(design)) {
            const drawn = outlineStrips(design, traced);
            expect(drawn, `${kind} ${degreesOf} ${deep}`).toHaveLength(traced.strips.length);
          }
        }
      }
    }
  });
});
