import { defined, err, ok, type Result } from '../brand.ts';
import { near } from '../geometry/numeric.ts';
import { lieOnEachOther, placeLine } from '../geometry/segment.ts';
import { type Affine, compose, invert } from '../geometry/space.ts';
import { cross, direction, dot, type Line, midpoint, norm } from '../geometry/vector.ts';
import type { Design, EdgeRef, Group, Join, MeasuredGroup } from '../model/design.ts';
import { type DesignIndex, edgeInGroup, edgeOf, indexDesign } from '../model/designIndex.ts';
import { edgeLengthOf, shapeEdges } from '../model/shape.ts';
import { APART } from '../tolerances.ts';
import { measuredGroup, replaceGroup } from './changeGroup.ts';
import type { Command, CommandError } from './command.ts';
import { defHasEdge, freeEdges, hasEdge, type PlacedEdge, sameEdge } from './edges.ts';
import { mergeExactly } from './exactGroups.ts';
import { singleTile } from './groups.ts';

type JoinEdges = Extract<Command, { kind: 'joinEdges' }>;

/** Why two edges can't be joined. null if they can. */
export function joinProblem(
  index: DesignIndex,
  { fixed, moving, planar }: Pick<JoinEdges, 'fixed' | 'moving' | 'planar'>,
): CommandError | null {
  if (!hasEdge(index, fixed)) return { kind: 'notFound' };
  if ('def' in moving) {
    if (!defHasEdge(index, moving.def, moving.edge)) return { kind: 'notFound' };
    if (index.partner(fixed)) return { kind: 'edgeAlreadyJoined' };
    const edge = defined(shapeEdges(index.def(moving.def).shape)[moving.edge], 'edge');
    return areEquallyLong(edgeOf(index, fixed), edge) ? null : { kind: 'edgeLengthMismatch' };
  }
  if (!hasEdge(index, moving)) return { kind: 'notFound' };
  if (sameEdge(fixed, moving)) return { kind: 'alreadyConnected' };
  if (index.partner(fixed) || index.partner(moving)) return { kind: 'edgeAlreadyJoined' };
  // Within a group, edges that lie on each other and aren't joined can come from a file.
  const isSameGroup = index.tile(fixed.tile).group.id === index.tile(moving.tile).group.id;
  if (planar && isSameGroup && !lieOnEachOther(edgeInGroup(index, fixed), edgeInGroup(index, moving))) {
    return { kind: 'alreadyConnected' };
  }
  return areEquallyLong(edgeOf(index, fixed), edgeOf(index, moving)) ? null : { kind: 'edgeLengthMismatch' };
}

const areEquallyLong = (a: Line<'tile'>, b: Line<'tile'>): boolean =>
  near(edgeLengthOf(a), edgeLengthOf(b), APART);

/**
 * Merges the moving edge's group into the fixed edge's. In planar mode it moves until the edges lie on each
 * other, and other edges that end up in the same place are joined too. Otherwise nothing moves and only the
 * two edges are joined.
 */
export function joinEdges(
  design: Design,
  { fixed, moving, planar }: JoinEdges,
  newId: () => string,
): Result<Design, CommandError> {
  const index = indexDesign(design);
  const problem = joinProblem(index, { fixed, moving, planar });
  if (problem) return err(problem);
  const fixedGroup = index.tile(fixed.tile).group;

  if ('def' in moving) {
    const { tile, group } = singleTile(index.def(moving.def), fixedGroup.toCanvas, newId);
    const withCopy = { ...design, groups: [...design.groups, group] };
    // A new copy has no place of its own to be joined from, so it always goes to the edge.
    const join: JoinEdges = { kind: 'joinEdges', fixed, moving: { tile, edge: moving.edge }, planar: true };
    return joinEdges(withCopy, join, newId);
  }

  const join = { a: fixed, b: moving };
  const movingGroup = index.tile(moving.tile).group;
  if (movingGroup.id === fixedGroup.id) {
    return ok(replaceGroup(design, fixedGroup.id, [joinWithin(index, fixedGroup, join, planar)]));
  }
  const merged = planar ? mergePlanar(index, join) : mergeWhereTheyAre(index, join);
  return ok(replaceGroup(replaceGroup(design, movingGroup.id, []), fixedGroup.id, [merged]));
}

function joinWithin(index: DesignIndex, group: Group, join: Join, planar: boolean): Group {
  if (!planar) return { ...group, nonPlanarJoins: [...group.nonPlanarJoins, join] };
  // In an exact group, edges that aren't joined yet only nearly lie on each other.
  const { planarJoins, ...measured } = measuredGroup(index, group.id);
  return { ...measured, planarJoins: [...planarJoins, join] };
}

/** Moves the group of the edge `b` against the edge `a`. */
function mergePlanar(index: DesignIndex, join: Join): Group {
  const place = ontoEdge(edgeInGroup(index, join.a), edgeInGroup(index, join.b));
  const freeOnSide = (edge: EdgeRef) =>
    freeEdges(index, index.tiles(index.tile(edge.tile).group.id)).filter(({ ref }) => !sameEdge(ref, edge));
  // Where tiles overlap, other edges can be in the same place as the two that were chosen.
  const others = touchingPairs(
    freeOnSide(join.a),
    freeOnSide(join.b).map(({ ref, line }) => ({ ref, line: placeLine(place, line) })),
  );
  const exact = mergeExactly(index, join, others);
  if (exact) return exact;
  const merged = mergeMeasured(index, join, place);
  return { ...merged, planarJoins: [...merged.planarJoins, join, ...others] };
}

/** Where two groups are on the canvas is measured, so the result is too. */
function mergeWhereTheyAre(index: DesignIndex, join: Join): MeasuredGroup {
  const [stays, comes] = [index.tile(join.a.tile).group, index.tile(join.b.tile).group];
  const merged = mergeMeasured(index, join, compose(invert(stays.toCanvas), comes.toCanvas));
  return { ...merged, nonPlanarJoins: [...merged.nonPlanarJoins, join] };
}

/** Both groups with the joins that they had. Tiles of the moving one come last: strip numbers depend on the order. */
function mergeMeasured(index: DesignIndex, { a, b }: Join, place: Affine<'group', 'group'>): MeasuredGroup {
  const stays = measuredGroup(index, index.tile(a.tile).group.id);
  const comes = measuredGroup(index, index.tile(b.tile).group.id);
  return {
    ...stays,
    tiles: [
      ...stays.tiles,
      ...comes.tiles.map((tile) => ({ ...tile, toGroup: compose(place, tile.toGroup) })),
    ],
    planarJoins: [...stays.planarJoins, ...comes.planarJoins],
    nonPlanarJoins: [...stays.nonPlanarJoins, ...comes.nonPlanarJoins],
  };
}

/** Each edge gets the first one that lies on it and is still free. */
function touchingPairs(fixed: readonly PlacedEdge[], moving: readonly PlacedEdge[]): readonly Join[] {
  const taken = new Set<PlacedEdge>();
  return fixed.flatMap((edge): readonly Join[] => {
    const match = moving.find((other) => !taken.has(other) && lieOnEachOther(edge.line, other.line));
    if (!match) return [];
    taken.add(match);
    return [{ a: edge.ref, b: match.ref }];
  });
}

/** Turns the moving edge to run against the fixed one, with their middles in the same place. */
function ontoEdge(fixed: Line<'group'>, moving: Line<'group'>): Affine<'group', 'group'> {
  const to = direction(fixed);
  const from = direction(moving);
  const lengths = norm(to) * norm(from);
  // A side can be typed so short that both its ends are rounded to the same place. It has no direction then.
  const cos = lengths === 0 ? -1 : -dot(from, to) / lengths;
  const sin = lengths === 0 ? 0 : -cross(from, to) / lengths;
  const target = midpoint(fixed);
  const middle = midpoint(moving);
  return {
    a: cos,
    b: sin,
    c: -sin,
    d: cos,
    e: target.x - (cos * middle.x - sin * middle.y),
    f: target.y - (sin * middle.x + cos * middle.y),
  };
}
