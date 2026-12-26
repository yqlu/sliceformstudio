import { shapeEdges } from '../../core/model/shape.ts';
import type { CustomTemplate, DrawnMotif, TileShape } from '../../core/model/tile.ts';
import { typedPairs } from '../../core/pattern/typedEdges.ts';
import { typedTileDef } from '../../core/typed/newTileDef.ts';

// Tiles and motifs for the figures, written as people type them in the app. What the app doesn't accept stops the build.

export const regular = (sides: number): TileShape => ({ kind: 'regular', sides });

export function typed(lengths: string, angles: string): TileShape {
  const made = typedTileDef({ lengths, angles }, () => 'figure');
  if (!made.ok) throw new Error(`${lengths} and ${angles} are no tile`);
  return made.value.shape;
}

/** Points are in edge lengths from the middle of the edge. */
type Template = Pick<CustomTemplate, 'edges'> & {
  readonly points: readonly (readonly [along: number, into: number])[];
  readonly symmetry?: CustomTemplate['symmetry'];
};

export const custom = (...templates: readonly Template[]): DrawnMotif => ({
  kind: 'custom',
  templates: templates.map(({ edges, points, symmetry = 'mirrorExtend' }) => ({
    edges,
    startOffset: 0,
    endOffset: 0,
    symmetry,
    controlPoints: points.map(([x, y]) => ({ x, y })),
  })),
});

/** By a rule, from edge 0 on. */
export const every = (interval: number, span: number, start = 0): CustomTemplate['edges'] => ({
  kind: 'every',
  interval,
  start,
  span,
});

export function list(text: string, shape: TileShape): CustomTemplate['edges'] {
  const read = typedPairs(text, shapeEdges(shape).length);
  if (!read.ok) throw new Error(`${text} is no list of edges`);
  return read.value;
}
