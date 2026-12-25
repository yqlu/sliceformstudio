import { assertNever, defined, edgeIndex } from '../brand.ts';
import { type Affine, apply, invert, type Point } from '../geometry/space.ts';
import { add, alongEdge } from '../geometry/vector.ts';
import { shapeEdges } from '../model/shape.ts';
import type { CustomTemplate, EdgePair, TileShape } from '../model/tile.ts';
import { edgeFrame } from './place.ts';

/**
 * The edges that a template connects. None for a rule with an interval below 1, a span of 0 or fractions.
 * Edge numbers wrap around in a list as well, so a list made for a tile with more sides can't fail.
 */
export function edgePairs(edges: CustomTemplate['edges'], sides: number): readonly EdgePair[] {
  switch (edges.kind) {
    case 'manual':
      return edges.pairs.map(({ start, end, flipped }) => ({
        start: edgeIndex(start, sides),
        end: edgeIndex(end, sides),
        flipped,
      }));
    case 'every': {
      const { interval, start, span } = edges;
      if (![interval, start, span].every(Number.isInteger) || interval < 1 || span === 0) return [];
      return Array.from({ length: sides }, (_, i) => i)
        .filter((i) => (i - start) % interval === 0)
        .map((i) => ({ start: edgeIndex(i, sides), end: edgeIndex(i + span, sides), flipped: false }));
    }
    default:
      return assertNever(edges);
  }
}

/**
 * Where a template's control points are on the tile. They are measured from the start edge of its rule or of
 * its first pair, even if the rule has no strand there or the pair is flipped. Edge 0 stands in for a start
 * that isn't a whole number.
 */
export function templateFrame(
  shape: TileShape,
  { edges, startOffset }: Pick<CustomTemplate, 'edges' | 'startOffset'>,
): Affine<'edge', 'tile'> {
  const lines = shapeEdges(shape);
  const start = edges.kind === 'every' ? edges.start : (edges.pairs[0]?.start ?? 0);
  const line = defined(lines[edgeIndex(Number.isInteger(start) ? start : 0, lines.length)], 'start edge');
  return edgeFrame(line, alongEdge(line, 0.5 + startOffset));
}

/** The template a Custom motif begins with. */
export const firstTemplate = (shape: TileShape): CustomTemplate =>
  withPointOnTile(shape, { kind: 'every', interval: 1, start: 0, span: 1 }, { x: -20, y: 10 });

/** The template that "Add new pattern" adds. */
export const addedTemplate = (shape: TileShape): CustomTemplate => {
  const sides = shapeEdges(shape).length;
  const pair = { start: edgeIndex(0, sides), end: edgeIndex(1, sides), flipped: false };
  return withPointOnTile(shape, { kind: 'manual', pairs: [pair] }, { x: -20, y: 20 });
};

function withPointOnTile(
  shape: TileShape,
  edges: CustomTemplate['edges'],
  at: Point<'tile'>,
): CustomTemplate {
  const placement = { edges, startOffset: 0 };
  const controlPoints = [apply(invert(templateFrame(shape, placement)), at)];
  return { ...placement, endOffset: 0, symmetry: 'mirrorExtend', controlPoints };
}

/** Moves the start of a template's strands. The control points stay where they are on the tile. */
export function moveTemplateStart(
  shape: TileShape,
  template: CustomTemplate,
  to: Partial<Pick<CustomTemplate, 'edges' | 'startOffset'>>,
): CustomTemplate {
  const moved = { ...template, ...to };
  const before = templateFrame(shape, template);
  const after = invert(templateFrame(shape, moved));
  return { ...moved, controlPoints: template.controlPoints.map((p) => apply(after, apply(before, p))) };
}

/**
 * Drops control points from the end, or adds some 10 px to the left of and below the last one. Points added
 * at the same time all go to the same place.
 */
export function withControlPointCount(
  shape: TileShape,
  template: CustomTemplate,
  count: number,
): CustomTemplate {
  const { controlPoints } = template;
  if (count <= controlPoints.length) return { ...template, controlPoints: controlPoints.slice(0, count) };
  const frame = templateFrame(shape, template);
  const last = controlPoints.at(-1);
  const added = add<'tile'>(last ? apply(frame, last) : { x: 0, y: 0 }, { x: -10, y: 10 });
  const extra = Array.from({ length: count - controlPoints.length }, () => apply(invert(frame), added));
  return { ...template, controlPoints: [...controlPoints, ...extra] };
}
