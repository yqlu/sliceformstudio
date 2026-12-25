import { edgeIndex } from '../brand.ts';
import { toRadians } from '../geometry/numeric.ts';
import { apply, invert, type Point } from '../geometry/space.ts';
import { shapeEdges } from '../model/shape.ts';
import type { CustomTemplate, TileShape } from '../model/tile.ts';
import { customStrands } from './custom.ts';
import { templateFrame } from './customTemplate.ts';
import { strandsInside } from './inside.ts';
import { placeStrands } from './place.ts';

/** The template a Custom motif begins with. */
export const firstTemplate = (shape: TileShape): CustomTemplate =>
  newTemplate(shape, { kind: 'every', interval: 1, start: 0, span: 1 }, { x: -20, y: 10 });

/** The template that "Add new pattern" adds. */
export const addedTemplate = (shape: TileShape): CustomTemplate => {
  const sides = shapeEdges(shape).length;
  const pair = { start: edgeIndex(0, sides), end: edgeIndex(1, sides), flipped: false };
  return newTemplate(shape, { kind: 'manual', pairs: [pair] }, { x: -20, y: 20 });
};

/**
 * With one control point. It is at `at` if the strands then stay inside the tile, as they do in most regular ones.
 * Otherwise it is close to the edge in a direction where they do.
 */
function newTemplate(shape: TileShape, edges: CustomTemplate['edges'], at: Point<'tile'>): CustomTemplate {
  const place = { edges, startOffset: 0 };
  const withPoint = (point: Point<'edge'>): CustomTemplate => ({
    ...place,
    endOffset: 0,
    symmetry: 'mirrorExtend',
    controlPoints: [point],
  });
  const fits = (template: CustomTemplate) =>
    strandsInside(shape, placeStrands(shape, customStrands(shapeEdges(shape).length, [template])));
  const usual = withPoint(apply(invert(templateFrame(shape, place)), at));
  // How far away the point is makes no difference, because its strand goes on until it meets its other half.
  return fits(usual) ? usual : (CLOSE_POINTS.map(withPoint).find(fits) ?? usual);
}

/** Straight into the tile, and then further and further to both sides. First comes the one towards the next edge. */
const CLOSE_POINTS: readonly Point<'edge'>[] = Array.from({ length: 35 }, (_, i) => {
  const angle = toRadians(90 + (i % 2 === 0 ? 1 : -1) * Math.ceil(i / 2) * 5);
  return { x: 0.2 * Math.cos(angle), y: 0.2 * Math.sin(angle) };
});
