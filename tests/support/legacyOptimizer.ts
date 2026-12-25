import type { TileDefId } from '../../src/core/brand.ts';
import { contains } from '../../src/core/geometry/polygon.ts';
import { apply, type Point } from '../../src/core/geometry/space.ts';
import { distance } from '../../src/core/geometry/vector.ts';
import type { Design } from '../../src/core/model/design.ts';
import { shapeEdges, shapeVertices } from '../../src/core/model/shape.ts';
import type { TileDef, TileShape } from '../../src/core/model/tile.ts';
import type { Constraint, FreeVariable } from '../../src/core/optimize/constraint.ts';
import { constraintValue } from '../../src/core/optimize/evaluate.ts';
import type { Vector } from '../../src/core/optimize/search.ts';
import { strandStops } from '../../src/core/optimize/trial.ts';
import { sizeOf, writeVariable } from '../../src/core/optimize/variables.ts';
import { templateFrame } from '../../src/core/pattern/customTemplate.ts';
import { generateStrands } from '../../src/core/pattern/generate.ts';
import { defOf, distanceTo, withMotifs } from './optimize.ts';

// What the legacy search minimized, so that its recorded runs can be followed step by step even where the
// optimizer does something else today. The measurements, the strands and the search are the optimizer's own.

/** The total of a refused step. */
export const LEGACY_REFUSED = 1e10;

/** The total for `design` with the motifs of `changed`, when the definitions in `varied` may move. */
export function legacyTotal(
  design: Design,
  changed: Design,
  varied: ReadonlySet<TileDefId>,
  constraints: readonly Constraint[],
): number {
  const defs = [...varied].map((id) => defOf(changed, id));
  // By strand number only.
  if (!defs.every((def) => stopSequence(def) === stopSequence(defOf(design, def.id)))) return LEGACY_REFUSED;
  const values = constraints.map((constraint) => {
    const value = constraintValue(changed, constraint);
    if (value.ok) return constraint.weight * value.value;
    if (value.error.kind !== 'cannotBisect') throw new Error(`Can't be measured: ${value.error.kind}`);
    // Segments that don't cross.
    return constraint.weight * 1e10;
  });
  return [...values, ...defs.map(legacyRepulsion)].reduce((sum, x) => sum + x, 0);
}

/** The design at one place of the search, also where a step is refused. */
export function designAt(design: Design, variables: readonly FreeVariable[], vector: Vector): Design {
  let used = 0;
  return variables.reduce((changed, variable) => {
    const values = vector.slice(used, used + sizeOf(variable));
    used += values.length;
    const { motif } = writeVariable(defOf(changed, variable.def), variable, values);
    return withMotifs(changed, [{ def: variable.def, motif }]);
  }, design);
}

const stopSequence = (def: TileDef): string =>
  strandStops(def)
    .map(({ stops }) => stops.map((stop) => (stop.crossing ? 'x' : 'o')).join(''))
    .join(' ');

export function legacyRepulsion(def: TileDef): number {
  const corners = strandStops(def).flatMap(({ stops }) => stops.filter((stop) => !stop.crossing));
  const crowding = corners.flatMap((a, i) =>
    corners.slice(0, i).map((b) => 50_000 * distance(a.point, b.point) ** -8),
  );
  return crowding.reduce((sum, x) => sum + x, 0) + legacyEdgePenalty(def);
}

/**
 * Looks at the control points of each template, once for every strand, and not at the strands. With
 * mirrorExtend the last one isn't drawn: it only says where the last piece of either half goes.
 */
export function legacyEdgePenalty(def: TileDef, points: 'all' | 'drawn' = 'all'): number {
  const { shape, motif } = def;
  if (motif.kind !== 'custom') return 0;
  const strands = strandStops(def);
  return motif.templates.reduce((sum, template, i) => {
    const frame = templateFrame(shape, template);
    const uses = strands.filter((strand) => strand.template === i).length;
    const { controlPoints, symmetry } = template;
    const counted =
      points === 'drawn' && symmetry === 'mirrorExtend' ? controlPoints.slice(0, -1) : controlPoints;
    return sum + uses * counted.reduce((all, point) => all + edgePenalty(shape, apply(frame, point)), 0);
  }, 0);
}

/** Today the penalty looks at the corners that are drawn, also at the one where extended rays meet. */
export const penaltyOfDrawnCorners = (def: TileDef): number =>
  generateStrands(def).reduce(
    (sum, { vertices, template = 0 }) => {
      const corners = vertices.slice(1, -1);
      const meeting = corners[(corners.length - 1) / 2];
      const extended =
        def.motif.kind === 'custom' && def.motif.templates[template]?.symmetry === 'mirrorExtend';
      return extended && meeting ? sum + edgePenalty(def.shape, meeting) : sum;
    },
    legacyEdgePenalty(def, 'drawn'),
  );

export function edgePenalty(shape: TileShape, point: Point<'tile'>): number {
  const away = Math.min(...shapeEdges(shape).map((edge) => distanceTo(edge, point)));
  return contains(shapeVertices(shape), point) ? Math.max(0, 1 - away / 5) : 1 + away ** 2;
}
