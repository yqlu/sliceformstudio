import type { CustomTemplate } from '../model/tile.ts';
import { edgePairs } from './customTemplate.ts';
import type { StrandSpec } from './strand.ts';

/** One strand for each pair of edges of each template. */
export function customStrands(sides: number, templates: readonly CustomTemplate[]): readonly StrandSpec[] {
  return templates.flatMap(({ edges, startOffset, endOffset, symmetry, controlPoints }, template) =>
    edgePairs(edges, sides).map(({ start, end, flipped }): StrandSpec => {
      // Not 0.5 - offset, which can differ in the last bit. Strands that end at the same spot are listed by
      // proportion first, so that bit decides their order.
      const proportion = (offset: number) => (flipped ? 1 - (0.5 + offset) : 0.5 + offset);
      const points = flipped ? controlPoints.map(({ x, y }) => ({ x: -x, y })) : controlPoints;
      return {
        start: { edge: start, proportion: proportion(startOffset) },
        end: { edge: end, proportion: proportion(endOffset) },
        path: { kind: 'edgeRelative', points, symmetry },
        template,
      };
    }),
  );
}
