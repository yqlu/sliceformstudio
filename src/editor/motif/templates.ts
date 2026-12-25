import { type Affine, apply, compose, invert, type Point } from '../../core/geometry/space.ts';
import { shapeEdges } from '../../core/model/shape.ts';
import type { CustomTemplate, EdgePair, TileShape } from '../../core/model/tile.ts';
import { edgePairs, moveTemplateStart, templateFrame } from '../../core/pattern/customTemplate.ts';

export type EdgeRule = Extract<CustomTemplate['edges'], { readonly kind: 'every' }>;

/** What all of them have in common, or null if they differ. */
export function shared<T, V>(items: readonly T[], pick: (item: T) => V): V | null {
  const [first, ...others] = items.map(pick);
  return first !== undefined && others.every((value) => value === first) ? first : null;
}

/** Changes the templates with these numbers and leaves the others as they are. */
export const changeTemplates = (
  templates: readonly CustomTemplate[],
  numbers: readonly number[],
  change: (template: CustomTemplate) => CustomTemplate,
): readonly CustomTemplate[] =>
  templates.map((template, i) => (numbers.includes(i) ? change(template) : template));

/** Changes parts of a rule. A list of edges stays as it is. */
export function changeRule(
  shape: TileShape,
  template: CustomTemplate,
  change: Partial<Omit<EdgeRule, 'kind'>>,
): CustomTemplate {
  const { edges } = template;
  return edges.kind === 'every'
    ? moveTemplateStart(shape, template, { edges: { ...edges, ...change } })
    : template;
}

/** Connects the same edges by a list. */
export function toList(shape: TileShape, template: CustomTemplate): CustomTemplate {
  if (template.edges.kind === 'manual') return template;
  const pairs = edgePairs(template.edges, shapeEdges(shape).length);
  return moveTemplateStart(shape, template, { edges: { kind: 'manual', pairs } });
}

/** Connects edges by the rule that its first two pairs follow. That is all of them if the list came from a rule. */
export function toRule(shape: TileShape, template: CustomTemplate): CustomTemplate {
  if (template.edges.kind === 'every') return template;
  const sides = shapeEdges(shape).length;
  const [first, second] = edgePairs(template.edges, sides);
  const start = first?.start ?? 0;
  const span = first ? (first.end - first.start + sides) % sides : 1;
  const interval = second && second.start > start ? second.start - start : sides;
  const edges: EdgeRule = { kind: 'every', interval, start, span: span || sides };
  return moveTemplateStart(shape, template, { edges });
}

/** As someone types it. */
export const pairsText = (pairs: readonly EdgePair[]): string =>
  JSON.stringify(pairs.map(({ start, end, flipped }) => (flipped ? [start, end, true] : [start, end])));

/** Mirrors a point at the line that leads straight into the tile. */
const FLIP: Affine<'edge', 'edge'> = { a: -1, b: 0, c: 0, d: 1, e: 0, f: 0 };

/** Where the control points of a template lie on the first of its strands. `templateFrame` doesn't flip that one. */
export function handleFrame(
  shape: TileShape,
  template: Pick<CustomTemplate, 'edges' | 'startOffset'>,
): Affine<'edge', 'tile'> {
  const { edges, startOffset } = template;
  const isFlipped = edges.kind === 'manual' && edges.pairs[0]?.flipped;
  if (!isFlipped) return templateFrame(shape, template);
  return compose(templateFrame(shape, { edges, startOffset: -startOffset }), FLIP);
}

export function moveControlPoint(
  shape: TileShape,
  template: CustomTemplate,
  number: number,
  to: Point<'tile'>,
): CustomTemplate {
  const moved = apply(invert(handleFrame(shape, template)), to);
  return {
    ...template,
    controlPoints: template.controlPoints.map((point, i) => (i === number ? moved : point)),
  };
}
