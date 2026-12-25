import { defined, err, ok } from '../brand.ts';
import { lieOnEachOther, placeLine } from '../geometry/segment.ts';
import { type Affine, apply, compose } from '../geometry/space.ts';
import { cross, direction, dot, type Line, midpoint, norm } from '../geometry/vector.ts';
import type { Crop, Design, EdgeRef, Group, Join, MeasuredGroup } from '../model/design.ts';
import { type DesignIndex, edgeInGroup, edgeOf, indexDesign } from '../model/designIndex.ts';
import { shapeEdges } from '../model/shape.ts';
import { measuredGroup, replaceGroup } from './changeGroup.ts';
import type { Command, CommandError, Outcome } from './command.ts';
import {
  areEquallyLong,
  defHasEdge,
  freeEdges,
  hasEdge,
  type PlacedEdge,
  sameEdge,
  wouldBeCroppedAndLinked,
} from './edges.ts';
import { mergeExactly } from './exactGroups.ts';
import { singleTile } from './groups.ts';

type JoinEdges = Extract<Command, { kind: 'joinEdges' }>;

/** Why two edges can't be joined. null if they can. */
export function joinProblem(
  index: DesignIndex,
  { fixed, moving }: Pick<JoinEdges, 'fixed' | 'moving'>,
): CommandError | null {
  if (!hasEdge(index, fixed)) return { kind: 'notFound' };
  if ('def' in moving) {
    if (!defHasEdge(index, moving.def, moving.edge)) return { kind: 'notFound' };
    if (index.partner(fixed)) return { kind: 'edgeAlreadyJoined' };
    const edge = defined(shapeEdges(index.def(moving.def).shape)[moving.edge], 'edge');
    if (!areEquallyLong(edgeOf(index, fixed), edge)) return { kind: 'edgeLengthMismatch' };
    return wouldBeCroppedAndLinked(index, [index.tile(fixed.tile).group]) ? CROPPED_AND_LINKED : null;
  }
  if (!hasEdge(index, moving)) return { kind: 'notFound' };
  if (sameEdge(fixed, moving)) return { kind: 'alreadyConnected' };
  if (index.partner(fixed) || index.partner(moving)) return { kind: 'edgeAlreadyJoined' };
  // Within a group, edges that lie on each other and aren't joined can come from a file.
  const groups = [index.tile(fixed.tile).group, index.tile(moving.tile).group] as const;
  const isSameGroup = groups[0] === groups[1];
  if (isSameGroup && !lieOnEachOther(edgeInGroup(index, fixed), edgeInGroup(index, moving))) {
    return { kind: 'alreadyConnected' };
  }
  if (!areEquallyLong(edgeOf(index, fixed), edgeOf(index, moving))) return { kind: 'edgeLengthMismatch' };
  return !isSameGroup && wouldBeCroppedAndLinked(index, groups) ? CROPPED_AND_LINKED : null;
}
const CROPPED_AND_LINKED: CommandError = { kind: 'croppedAndLinked' };

/**
 * Moves the moving edge's group until the two edges lie on each other, and merges it into the fixed edge's. Other edges
 * that end up in the same place are joined too, also if they were linked to each other.
 */
export function joinEdges(design: Design, { fixed, moving }: JoinEdges, newId: () => string): Outcome {
  const index = indexDesign(design);
  const problem = joinProblem(index, { fixed, moving });
  if (problem) return err(problem);
  const fixedGroup = index.tile(fixed.tile).group;

  if ('def' in moving) {
    const { tile, group } = singleTile(index.def(moving.def), fixedGroup.toCanvas, newId);
    const withCopy = { ...design, groups: [...design.groups, group] };
    return joinEdges(withCopy, { kind: 'joinEdges', fixed, moving: { tile, edge: moving.edge } }, newId);
  }

  const join = { a: fixed, b: moving };
  const movingGroup = index.tile(moving.tile).group;
  if (movingGroup.id === fixedGroup.id) {
    // In an exact group, edges that aren't joined yet only nearly lie on each other.
    const measured = measuredGroup(index, fixedGroup.id);
    return ok(replaceGroup(design, fixedGroup.id, [{ ...measured, joins: [...measured.joins, join] }]));
  }
  const { group, closed, lostCrop } = merge(index, join);
  const merged = replaceGroup(replaceGroup(design, movingGroup.id, []), fixedGroup.id, [group]);
  const links = closed.length === 0 ? design.links : design.links.filter((link) => !closed.includes(link));
  return { ...ok({ ...merged, links }), lostCrop };
}

interface Merged {
  readonly group: Group;
  /** Links whose edges lie on each other now. They are among the joins of the group. */
  readonly closed: readonly Join[];
  readonly lostCrop: boolean;
}

/** Moves the group of the edge `b` against the edge `a`. */
function merge(index: DesignIndex, join: Join): Merged {
  const groupOf = ({ tile }: EdgeRef) => index.tile(tile).group.id;
  const place = ontoEdge(edgeInGroup(index, join.a), edgeInGroup(index, join.b));
  const freeOnSide = (edge: EdgeRef) =>
    freeEdges(index, index.tiles(groupOf(edge))).filter(({ ref }) => !sameEdge(ref, edge));
  // Where tiles overlap, other edges can be in the same place as the two that were chosen.
  const touching = touchingPairs(
    freeOnSide(join.a),
    freeOnSide(join.b).map(({ ref, line }) => ({ ref, line: placeLine(place, line) })),
  );
  /** With the edge of the group that stays first. */
  const inOrder = ({ a, b }: Join): Join => (groupOf(a) === groupOf(join.a) ? { a, b } : { a: b, b: a });
  const closed = index.links(groupOf(join.a)).filter((link) => {
    const { a, b } = inOrder(link);
    if (groupOf(b) !== groupOf(join.b)) return false;
    return lieOnEachOther(edgeInGroup(index, a), placeLine(place, edgeInGroup(index, b)));
  });
  const others = [...touching, ...closed.map(inOrder)];
  const group = mergeExactly(index, join, others) ?? mergeMeasured(index, join, place, others);
  const [stays, comes] = [index.tile(join.a.tile).group, index.tile(join.b.tile).group];
  const isStayingLarger = stays.tiles.length >= comes.tiles.length;
  const crop = isStayingLarger ? stays.crop : placedCrop(comes.crop, place);
  const lost = isStayingLarger ? comes.crop : stays.crop;
  return { group: { ...group, crop }, closed, lostCrop: lost !== null };
}

const placedCrop = (crop: Crop | null, place: Affine<'group', 'group'>): Crop | null =>
  crop && { ...crop, corners: crop.corners.map((corner) => apply(place, corner)) };

/** Both groups with the joins that they had. Tiles of the moving one come last: strip numbers depend on the order. */
function mergeMeasured(
  index: DesignIndex,
  join: Join,
  place: Affine<'group', 'group'>,
  others: readonly Join[],
): MeasuredGroup {
  const stays = measuredGroup(index, index.tile(join.a.tile).group.id);
  const comes = measuredGroup(index, index.tile(join.b.tile).group.id);
  return {
    ...stays,
    tiles: [
      ...stays.tiles,
      ...comes.tiles.map((tile) => ({ ...tile, toGroup: compose(place, tile.toGroup) })),
    ],
    joins: [...stays.joins, ...comes.joins, join, ...others],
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
