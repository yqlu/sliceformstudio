import { err, ok, type Result } from '../brand.ts';
import { near, TOLERANCE } from '../geometry/numeric.ts';
import { lieOnEachOther, placeLine } from '../geometry/segment.ts';
import { type Affine, compose, invert } from '../geometry/space.ts';
import { cross, direction, dot, type Line, midpoint, norm } from '../geometry/vector.ts';
import type { Design, EdgeRef, Join, MeasuredGroup } from '../model/design.ts';
import { type DesignIndex, edgeInGroup, edgeOf, indexDesign } from '../model/designIndex.ts';
import { edgeLengthOf } from '../model/shape.ts';
import type { Command, CommandError } from './command.ts';
import { defHasEdge, freeEdges, hasEdge, type PlacedEdge, sameEdge } from './edges.ts';
import { measuredGroup, replaceGroup, singleTile } from './groups.ts';

type JoinEdges = Extract<Command, { kind: 'joinEdges' }>;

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
  if (!hasEdge(index, fixed)) return err({ kind: 'notFound' });
  const fixedGroup = index.tile(fixed.tile).group;

  if ('def' in moving) {
    if (!defHasEdge(index, moving.def, moving.edge)) return err({ kind: 'notFound' });
    const { tile, group } = singleTile(index.def(moving.def), fixedGroup.toCanvas, newId);
    const withCopy = { ...design, groups: [...design.groups, group] };
    // A new copy has no place of its own to be joined from, so it always goes to the edge.
    const join: JoinEdges = { kind: 'joinEdges', fixed, moving: { tile, edge: moving.edge }, planar: true };
    return joinEdges(withCopy, join, newId);
  }

  if (!hasEdge(index, moving)) return err({ kind: 'notFound' });
  const movingGroup = index.tile(moving.tile).group;
  const isSameGroup = movingGroup.id === fixedGroup.id;
  if (sameEdge(fixed, moving)) return err({ kind: 'alreadyConnected' });
  if (index.partner(fixed) || index.partner(moving)) return err({ kind: 'edgeAlreadyJoined' });
  // Within a group, edges that lie on each other and aren't joined can come from a file.
  if (planar && isSameGroup && !lieOnEachOther(edgeInGroup(index, fixed), edgeInGroup(index, moving))) {
    return err({ kind: 'alreadyConnected' });
  }
  const length = (edge: EdgeRef) => edgeLengthOf(edgeOf(index, edge));
  if (!near(length(fixed), length(moving), TOLERANCE.position)) return err({ kind: 'edgeLengthMismatch' });

  const joined = isSameGroup
    ? withJoins(measuredGroup(index, fixedGroup.id), [{ a: fixed, b: moving }], planar)
    : mergeGroups(index, fixed, moving, planar);
  const withoutMoving = isSameGroup ? design : replaceGroup(design, movingGroup.id, []);
  return ok(replaceGroup(withoutMoving, fixedGroup.id, [joined]));
}

const withJoins = (group: MeasuredGroup, joins: readonly Join[], planar: boolean): MeasuredGroup =>
  planar
    ? { ...group, planarJoins: [...group.planarJoins, ...joins] }
    : { ...group, nonPlanarJoins: [...group.nonPlanarJoins, ...joins] };

/** Tiles of the moving group come last. Strip numbers depend on the order. */
function mergeGroups(index: DesignIndex, fixed: EdgeRef, moving: EdgeRef, planar: boolean): MeasuredGroup {
  const stays = measuredGroup(index, index.tile(fixed.tile).group.id);
  const comes = measuredGroup(index, index.tile(moving.tile).group.id);
  const place = planar
    ? ontoEdge(edgeInGroup(index, fixed), edgeInGroup(index, moving))
    : compose(invert(stays.toCanvas), comes.toCanvas);
  const merged: MeasuredGroup = {
    ...stays,
    tiles: [
      ...stays.tiles,
      ...comes.tiles.map((tile) => ({ ...tile, toGroup: compose(place, tile.toGroup) })),
    ],
    planarJoins: [...stays.planarJoins, ...comes.planarJoins],
    nonPlanarJoins: [...stays.nonPlanarJoins, ...comes.nonPlanarJoins],
  };
  const chosen: Join = { a: fixed, b: moving };
  if (!planar) return withJoins(merged, [chosen], planar);
  // Where tiles overlap, other edges can be in the same place as the two that were chosen.
  const others = touchingPairs(
    freeEdges(index, index.tiles(stays.id)).filter(({ ref }) => !sameEdge(ref, fixed)),
    freeEdges(index, index.tiles(comes.id))
      .filter(({ ref }) => !sameEdge(ref, moving))
      .map(({ ref, line }) => ({ ref, line: placeLine(place, line) })),
  );
  return withJoins(merged, [chosen, ...others], planar);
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
