import { defined, err, ok } from '../brand.ts';
import { turnedOff } from '../crop/crop.ts';
import { ontoEdge } from '../geometry/fit.ts';
import type { Polygon } from '../geometry/polygon.ts';
import { lieOnEachOther, placeLine } from '../geometry/segment.ts';
import { type Affine, apply, compose } from '../geometry/space.ts';
import { samePlace } from '../geometry/vector.ts';
import type { Crop, Design, EdgeRef, Group, Join, MeasuredGroup } from '../model/design.ts';
import { type DesignIndex, edgeInGroup, edgeOf, indexDesign } from '../model/designIndex.ts';
import { shapeEdges } from '../model/shape.ts';
import { APART } from '../tolerances.ts';
import { measuredGroup, replaceGroup } from './changeGroup.ts';
import type { Command, CommandError, CropChange, Outcome } from './command.ts';
import { areEquallyLong, defHasEdge, freeEdges, hasEdge, type PlacedEdge, sameEdge } from './edges.ts';
import { mergeExactly } from './exactGroups.ts';
import { singleTile } from './groups.ts';
import { wouldOverlap } from './wouldOverlap.ts';

type JoinEdges = Extract<Command, { kind: 'joinEdges' }>;

/** Why two edges can't be joined. null if they can. */
export function joinProblem(
  index: DesignIndex,
  { fixed, moving, mayOverlap = false }: Omit<JoinEdges, 'kind'>,
): CommandError | null {
  if (!hasEdge(index, fixed)) return { kind: 'notFound' };
  if ('def' in moving) {
    if (!defHasEdge(index, moving.def, moving.edge)) return { kind: 'notFound' };
    if (index.partner(fixed)) return { kind: 'edgeAlreadyJoined' };
    const edge = defined(shapeEdges(index.def(moving.def).shape)[moving.edge], 'edge');
    if (!areEquallyLong(edgeOf(index, fixed), edge)) return { kind: 'edgeLengthMismatch' };
    return !mayOverlap && wouldOverlap(index, fixed, moving) ? { kind: 'tilesWouldOverlap' } : null;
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
  if (isSameGroup) return null;
  return !mayOverlap && wouldOverlap(index, fixed, moving) ? { kind: 'tilesWouldOverlap' } : null;
}

/**
 * Moves the moving edge's group until the two edges lie on each other, and merges it into the fixed edge's. Other edges
 * that end up in the same place are joined too, also if they were linked to each other.
 */
export function joinEdges(design: Design, command: JoinEdges, newId: () => string): Outcome {
  const { fixed, moving } = command;
  const index = indexDesign(design);
  const problem = joinProblem(index, command);
  if (problem) return err(problem);
  const fixedGroup = index.tile(fixed.tile).group;

  if ('def' in moving) {
    const { tile, group } = singleTile(index.def(moving.def), fixedGroup.toCanvas, newId);
    const withCopy = { ...design, groups: [...design.groups, group] };
    // Whether tiles would overlap was looked at just now.
    const same = { kind: 'joinEdges', fixed, moving: { tile, edge: moving.edge }, mayOverlap: true } as const;
    return joinEdges(withCopy, same, newId);
  }

  const join = { a: fixed, b: moving };
  const movingGroup = index.tile(moving.tile).group;
  if (movingGroup.id === fixedGroup.id) {
    // In an exact group, edges that aren't joined yet only nearly lie on each other.
    const measured = measuredGroup(index, fixedGroup.id);
    return ok(replaceGroup(design, fixedGroup.id, [{ ...measured, joins: [...measured.joins, join] }]));
  }
  const { group, closed, cropChange } = merge(index, join);
  const merged = replaceGroup(replaceGroup(design, movingGroup.id, []), fixedGroup.id, [group]);
  const links = closed.length === 0 ? design.links : design.links.filter((link) => !closed.includes(link));
  return { ...ok({ ...merged, links }), cropChange };
}

interface Merged {
  readonly group: Group;
  /** Links whose edges lie on each other now. They are among the joins of the group. */
  readonly closed: readonly Join[];
  readonly cropChange: CropChange | null;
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
  const crops = [stays.crop, placedCrop(comes.crop, place)] as const;
  // The larger group decides.
  const [crop, other] = stays.tiles.length >= comes.tiles.length ? crops : [crops[1], crops[0]];
  const isTie = stays.tiles.length === comes.tiles.length;
  const cropChange = changeOf(crop, other);
  return {
    group: { ...group, crop: turnedOff(crop) },
    closed,
    cropChange: cropChange === 'noneIsLeft' && isTie ? 'noneOfEqualIsLeft' : cropChange,
  };
}

/** What there is to say if the first of two crops is left, turned off. */
function changeOf(crop: Crop | null, other: Crop | null): CropChange | null {
  if (!crop) return other && 'noneIsLeft';
  // The parts of a broken group have the same one, and it lies on itself when they are joined again.
  if (other?.isOn && !isSamePolygon(crop.corners, other.corners)) return 'oneIsLeft';
  // One that was off and is in another place only comes from tiles that were taken off and joined somewhere else.
  return crop.isOn || other?.isOn ? 'turnedOff' : null;
}

/** Whichever corner is listed first. */
const isSamePolygon = (a: Polygon<'group'>, b: Polygon<'group'>): boolean =>
  a.length === b.length &&
  a.some((_, from) =>
    b.every((corner, i) => samePlace(corner, defined(a[(from + i) % a.length], 'corner'), APART)),
  );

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
