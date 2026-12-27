import { defined, edgeIndex, type GroupId } from '../brand.ts';
import { wrap } from '../exact/integers.ts';
import { type ExactLength, piFraction, type RingSize } from '../exact/ring.ts';
import { EDGE_UNIT } from '../geometry/numeric.ts';
import { overlap } from '../geometry/overlap.ts';
import type { Polygon } from '../geometry/polygon.ts';
import { placeLine } from '../geometry/segment.ts';
import { apply, type Point } from '../geometry/space.ts';
import { direction, type Line, midpoint, samePlace } from '../geometry/vector.ts';
import type { EdgeRef, ExactGroup, Group, Join } from '../model/design.ts';
import type { DesignIndex, PlacedTile } from '../model/designIndex.ts';
import { exactEdges } from '../model/exactGroup.ts';
import { exactSide, isPolygon, isUnitRegular, knownShapeOf } from '../model/exactShape.ts';
import { centered, shapeEdges, shapeVertices } from '../model/shape.ts';
import type { ExactShape, TileShape } from '../model/tile.ts';
import { recognizeShape } from '../recognize/shape.ts';
import { APART, LEAST_CREASE } from '../tolerances.ts';
import { roundedFit } from './roundedFit.ts';

/** An area that the tiles of one group enclose completely, so that one tile can be joined to all edges around it. */
export interface Gap {
  readonly group: GroupId;
  /** As its group is. Then only a tile that fits exactly leaves the group exact. */
  readonly isExact: boolean;
  /** The free edges around it. Side i of a tile that fills it lies on edges[i]. */
  readonly edges: readonly EdgeRef[];
  /** Where these edges are. In a measured group, the ends of two that are next to each other can be up to a pixel apart. */
  readonly lines: readonly Line<'group'>[];
  /** Clockwise on the screen, as in a tile. Side i runs from corner i to corner i + 1. */
  readonly corners: Polygon<'group'>;
  /** What a tile has to look like to fill it, with the same corners and sides in the same order. */
  readonly shape: TileShape;
}

/** Gaps depend on nothing but the tiles and joins of a group, so they stay the same when it moves. */
const known = new WeakMap<Group['tiles'], { readonly joins: Joins; readonly gaps: readonly Gap[] }>();
type Joins = readonly Join[] | null;

/**
 * All gaps that a group encloses, in the order of its tiles. One with a linked edge is none, because no tile could be joined
 * there.
 */
export function gapsIn(index: DesignIndex, id: GroupId): readonly Gap[] {
  const group = index.group(id);
  const joins = group.kind === 'measured' ? group.joins : null;
  let found = known.get(group.tiles);
  if (found?.joins !== joins) {
    found = { joins, gaps: findGaps(index, group) };
    known.set(group.tiles, found);
  }
  return found.gaps.filter(({ edges }) => !edges.some((edge) => index.partner(edge)));
}

/** The gap that a free edge belongs to. null if it is on the outline of its group, or not there any more. */
export const gapAt = (index: DesignIndex, { tile, edge }: EdgeRef): Gap | null =>
  (index.hasTile(tile) &&
    gapsIn(index, index.tile(tile).group.id).find(({ edges }) =>
      edges.some((other) => other.tile === tile && other.edge === edge),
    )) ||
  null;

/** A side of a gap: a free edge, walked the other way round than in its tile. */
interface Side {
  readonly edge: EdgeRef;
  readonly line: Line<'group'>;
  /** Names for the places where it begins and ends. */
  readonly from: string;
  readonly to: string;
  /** Where it points, in parts of a full turn. */
  readonly heading: number;
  /** null in measured groups. */
  readonly length: ExactLength | null;
}

/** How a group measures turns: exactly in steps of 180°/Q, or in radians. */
interface Turns {
  readonly full: number;
  /** Less than this is no turn at all. */
  readonly least: number;
}

function findGaps(index: DesignIndex, group: Group): readonly Gap[] {
  const tiles = index.tiles(group.id);
  const [sides, turns] =
    group.kind === 'exact'
      ? [exactSides(index, tiles, group), { full: 2 * group.ring.order, least: 1 }]
      : [measuredSides(index, tiles), { full: 2 * Math.PI, least: LEAST_CREASE }];
  const outlines = outlinesOf(sides, turns);
  const covers = outlines.length > 0 ? tiles.map(coverOf) : [];
  return outlines.flatMap((outline): readonly Gap[] => {
    const corners = outline.map(({ side }, i) =>
      midpoint([side.line[0], defined(outline.at(i - 1), 'side').side.line[1]]),
    );
    const shape = group.kind === 'exact' ? exactShapeOf(outline, group.ring) : measuredShapeOf(corners);
    if (!shape || isCovered(corners, covers)) return [];
    const edges = outline.map(({ side }) => side.edge);
    const lines = outline.map(({ side: { line } }): Line<'group'> => [line[1], line[0]]);
    const isExact = group.kind === 'exact';
    // Nobody would see that the tile isn't joined on one side.
    if (!isExact && !roundedFit(shape, 0, lines)) return [];
    return [{ group: group.id, isExact, edges, lines, corners, shape }];
  });
}

/** Edges that are linked where they are lie on the border of a gap as well. */
const isOpen = (index: DesignIndex, edge: EdgeRef): boolean => index.partner(edge)?.isLink ?? true;

const exactSides = (
  index: DesignIndex,
  tiles: readonly PlacedTile[],
  { tiles: places, ring }: ExactGroup,
): readonly Side[] =>
  tiles.flatMap(({ id, def, position, toGroup }) => {
    const shape = knownShapeOf(def);
    const lines = shapeEdges(shape);
    return exactEdges(defined(places[position], 'tile'), shape, ring).flatMap(
      ({ fromName, to, heading }, i, { length: count }): readonly Side[] => {
        const edge = { tile: id, edge: edgeIndex(i, count) };
        if (!isOpen(index, edge)) return [];
        const [from, end] = placeLine(toGroup, defined(lines[i], 'edge'));
        return [
          {
            edge,
            line: [end, from],
            from: to.join(),
            to: fromName,
            heading: heading + ring.order,
            length: exactSide(shape, edge.edge),
          },
        ];
      },
    );
  });

function measuredSides(index: DesignIndex, tiles: readonly PlacedTile[]): readonly Side[] {
  const nameOf = placeNames();
  return tiles.flatMap(({ id, def, toGroup }) =>
    shapeEdges(def.shape).flatMap((own, i, { length: count }): readonly Side[] => {
      const edge = { tile: id, edge: edgeIndex(i, count) };
      if (!isOpen(index, edge)) return [];
      const [to, from] = placeLine(toGroup, own);
      const { x, y } = direction<'group'>([from, to]);
      const heading = Math.atan2(y, x);
      return [{ edge, line: [from, to], from: nameOf(from), to: nameOf(to), heading, length: null }];
    }),
  );
}

/** Gives places that are less than a pixel apart the same name, as joined edges in rounded groups can be. */
function placeNames(): (place: Point<'group'>) => string {
  const cells = new Map<string, { readonly place: Point<'group'>; readonly name: string }[]>();
  let count = 0;
  return (place) => {
    const [column, row] = [Math.floor(place.x / APART), Math.floor(place.y / APART)];
    for (const x of [column, column - 1, column + 1]) {
      for (const y of [row, row - 1, row + 1]) {
        const same = cells.get(`${x} ${y}`)?.find((other) => samePlace(other.place, place, APART));
        if (same) return same.name;
      }
    }
    const name = `${count++}`;
    const key = `${column} ${row}`;
    cells.set(key, [...(cells.get(key) ?? []), { place, name }]);
    return name;
  };
}

interface Corner {
  readonly side: Side;
  /** Between this side and the one before, on the inside. */
  readonly angle: number;
}

/**
 * Goes around everything that is enclosed. Where several borders meet in a corner, it keeps to the same area and goes on with the
 * side that is next to this one, so that two areas that only share that corner stay apart.
 */
function outlinesOf(sides: readonly Side[], { full, least }: Turns): readonly (readonly Corner[])[] {
  const leaving = new Map<string, Side[]>();
  for (const side of sides) leaving.set(side.from, [...(leaving.get(side.from) ?? []), side]);
  const nextTo = (side: Side): Corner | null => {
    let next: Corner | null = null;
    for (const other of leaving.get(side.to) ?? []) {
      const inside = wrap(full / 2 - (other.heading - side.heading), full);
      // No angle at all means that one side runs back along the other, as it does all around both of them.
      const angle = inside < least ? full : inside;
      if (!next || angle < next.angle) next = { side: other, angle };
    }
    return next;
  };
  const done = new Set<Side>();
  return sides.flatMap((first) => {
    const outline: Corner[] = [];
    let at: Corner | null = nextTo(first);
    while (at && !done.has(at.side)) {
      done.add(at.side);
      outline.push(at);
      at = nextTo(at.side);
    }
    const start = outline.findIndex(({ side }) => side === first);
    if (start < 0 || at?.side !== outline[0]?.side) return [];
    // Around an area, the angles add up to that of a polygon. Around the group itself, they are the outer ones.
    const sum = outline.reduce((total, { angle }) => total + angle, 0);
    const isEnclosed = Math.abs(sum - ((outline.length - 2) * full) / 2) < full / 4;
    const isSimple = outline.every(({ angle }) => angle < full - least / 2);
    return isEnclosed && isSimple ? [[...outline.slice(start), ...outline.slice(0, start)]] : [];
  });
}

function exactShapeOf(outline: readonly Corner[], { order }: RingSize): TileShape | null {
  const shape: ExactShape = {
    kind: 'exact',
    angles: outline.map(({ angle }) => piFraction(angle, order)),
    lengths: outline.map(({ side }) => defined(side.length, 'exact length')),
  };
  if (!isPolygon(shape)) return null;
  return isUnitRegular(shape) ? { kind: 'regular', sides: outline.length } : shape;
}

/** Exact if it can be, as for a tile of an old file. Then the group can become exact once nothing else is in the way. */
function measuredShapeOf(corners: Polygon<'group'>): TileShape {
  const vertices = centered(corners.map(({ x, y }) => ({ x: x / EDGE_UNIT, y: y / EDGE_UNIT })));
  const read = recognizeShape(vertices, []);
  return read.ok ? read.value.readings[0].shape : { kind: 'measured', vertices };
}

/** What a tile lies over. */
interface Cover {
  readonly outline: Polygon<'group'>;
  readonly box: Box;
}
const coverOf = ({ def, toGroup }: PlacedTile): Cover => {
  const outline = shapeVertices(def.shape).map((corner) => apply(toGroup, corner));
  return { outline, box: boxOf(outline) };
};

/** Whether a tile lies over a part of it. Tiles can overlap, and then what is between their edges isn't free. */
function isCovered(corners: Polygon<'group'>, covers: readonly Cover[]): boolean {
  const own = boxOf(corners);
  return covers.some(
    ({ outline, box }) =>
      box.left < own.right &&
      own.left < box.right &&
      box.top < own.bottom &&
      own.top < box.bottom &&
      overlap(corners, outline),
  );
}

interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}
function boxOf(corners: Polygon<'group'>): Box {
  const [xs, ys] = [corners.map(({ x }) => x), corners.map(({ y }) => y)];
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}
