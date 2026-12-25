import { defined, degrees, edgeIndex } from '../brand.ts';
import { apply, rotation } from '../geometry/space.ts';
import { alongEdge, direction, scale, subtract } from '../geometry/vector.ts';
import { edgeLengthOf, shapeEdges } from '../model/shape.ts';
import type { CustomTemplate, EdgePair, Motif, TemplateSymmetry, TileShape } from '../model/tile.ts';
import { edgePairs } from '../pattern/customTemplate.ts';
import type { LegacyTemplate, LegacyTile } from './schema.ts';

export function importMotif(tile: LegacyTile, shape: TileShape): Motif {
  if (tile.infer) return { kind: 'infer' };
  const params = tile.patternParams;
  if (!params) return { kind: 'none' };
  const angle = degrees(params.param1);
  switch (params.index) {
    case 0:
      return { kind: 'star', angle, depth: params.param2 };
    case 1:
      return { kind: 'rosette', angle, depth: params.param2 };
    case 2:
      return { kind: 'extendedRosette', angle, depth: params.param2 };
    case 3:
      return { kind: 'hankin', angle, offset: params.param2 };
    case 4:
      return { kind: 'infer' };
    default:
      return { kind: 'custom', templates: (tile.customTemplate ?? []).map((t) => importTemplate(t, shape)) };
  }
}

/** A template that was added and not changed since says mirrorNoCrop, but is drawn like mirrorCrop. */
function symmetryOf({
  symmetrySpec,
  isSymmetric = symmetrySpec !== 'noMirror',
  isCropped = symmetrySpec === 'mirrorCrop',
}: LegacyTemplate): TemplateSymmetry {
  if (!isSymmetric) return 'none';
  return isCropped ? 'mirrorExtend' : 'mirrorTruncate';
}

function importTemplate(template: LegacyTemplate, shape: TileShape): CustomTemplate {
  const edges = shapeEdges(shape);
  const sides = edges.length;
  const pairs = template.applicableEdges.map(
    ([start, end, flipped]): EdgePair => ({
      start: edgeIndex(start, sides),
      end: edgeIndex(end, sides),
      flipped: Boolean(flipped),
    }),
  );
  const rule = {
    kind: 'every',
    interval: template.patternInterval,
    start: template.startEdge,
    span: template.patternDepth,
  } as const;
  // Strata has a template marked as following the rule whose edges don't.
  const followsRule = template.edgesSpec === 'auto' && samePairs(pairs, edgePairs(rule, sides));

  // Legacy control points are in the tile frame, dragged on the template's first edge.
  const edge = defined(edges[edgeIndex(template.startEdge, sides)], 'start edge');
  const origin = alongEdge(edge, template.startProportion);
  const along = direction(edge);
  const turn = rotation<'tile', 'edge'>(-Math.atan2(along.y, along.x));
  const length = edgeLengthOf(edge);
  return {
    edges: followsRule ? rule : { kind: 'manual', pairs },
    startOffset: template.startProportion - 0.5,
    endOffset: template.endProportion - 0.5,
    symmetry: symmetryOf(template),
    controlPoints: template.points.map(({ transform: [x, y] }) =>
      scale(apply(turn, subtract({ x: x[2], y: y[2] }, origin)), 1 / length),
    ),
  };
}

const samePairs = (a: readonly EdgePair[], b: readonly EdgePair[]): boolean =>
  a.length === b.length &&
  a.every(
    (pair, i) => pair.start === b[i]?.start && pair.end === b[i]?.end && pair.flipped === b[i]?.flipped,
  );
