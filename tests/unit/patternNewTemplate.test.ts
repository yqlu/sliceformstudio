import { describe, expect, test } from 'vitest';
import { apply } from '../../src/core/geometry/space.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import type { CustomTemplate, TileShape } from '../../src/core/model/tile.ts';
import { customStrands } from '../../src/core/pattern/custom.ts';
import { templateFrame } from '../../src/core/pattern/customTemplate.ts';
import { strandsInside } from '../../src/core/pattern/inside.ts';
import { addedTemplate, firstTemplate } from '../../src/core/pattern/newTemplate.ts';
import { placeStrands } from '../../src/core/pattern/place.ts';
import { typedTileDef } from '../../src/core/typed/newTileDef.ts';
import { expectPoint, idSource, openCorpus } from '../support/compare.ts';
import { DESIGNS } from '../support/recordings.ts';

const regular = (sides: number): TileShape => ({ kind: 'regular', sides });
function typed(lengths: string, angles: string): TileShape {
  const made = typedTileDef({ lengths, angles }, idSource());
  if (!made.ok) throw new Error(`Not a tile: ${made.error.kind}`);
  return made.value.shape;
}
const SHAPES: readonly (readonly [name: string, shape: TileShape])[] = [
  ...Array.from({ length: 16 }, (_, i) => [`${i + 3} sides`, regular(i + 3)] as const),
  ['thin rhombus', typed('1, 1, 1, 1', '10, 170, 10, 170')],
  ['bowtie', typed('1, 1, 1, 1, 1, 1', '72, 216, 72, 72, 216, 72')],
  ['kite', typed('phi, 1, 1, phi', '72, 144, 72, 72')],
  ['dart', typed('phi, 1, 1, phi', '36, 216, 36, 72')],
  ['arrow', typed('1, 1, 1, 1, 1, 1', '120, 120, 120, 60, 240, 60')],
  ['long rectangle', typed('4, 1, 4, 1', '90, 90, 90, 90')],
  ...DESIGNS.flatMap((name) =>
    openCorpus(name).design.palette.map(({ shape }, i) => [`${name} tile ${i}`, shape] as const),
  ),
];

describe.each([
  ['the first template', firstTemplate, [-20, 10]],
  ['a template that is added', addedTemplate, [-20, 20]],
] as const)('%s', (_, make, [x, y]) => {
  const pointOf = (shape: TileShape, template: CustomTemplate) =>
    template.controlPoints.map((point) => apply(templateFrame(shape, template), point));

  test('has strands, and all of them stay inside the tile, whatever its shape is', () => {
    for (const [name, shape] of SHAPES) {
      const strands = placeStrands(shape, customStrands(shapeEdges(shape).length, [make(shape)]));
      expect(strands.length, name).toBeGreaterThan(0);
      expect(strandsInside(shape, strands), name).toBe(true);
    }
  });

  test('has its control point where the legacy app puts it if that fits', () => {
    for (let sides = 5; sides <= 18; sides++) {
      const [point, ...others] = pointOf(regular(sides), make(regular(sides)));
      expect(others).toEqual([]);
      expectPoint(point ?? { x: NaN, y: NaN }, [x, y], 1e-9, `${sides} sides`);
    }
  });
});
