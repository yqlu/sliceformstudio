import { defined, type EdgeIndex, edgeIndex, type TileDefId } from '../brand.ts';
import { ontoEdge } from '../geometry/fit.ts';
import { overlap } from '../geometry/overlap.ts';
import { placeLine } from '../geometry/segment.ts';
import { type Affine, apply, compose, identity, invert, type Point } from '../geometry/space.ts';
import { distance, norm } from '../geometry/vector.ts';
import type { EdgeRef, ExactGroup } from '../model/design.ts';
import { type DesignIndex, edgeInGroup } from '../model/designIndex.ts';
import { exactEdges, toGroupOf } from '../model/exactGroup.ts';
import { isKnown, knownShapeOf } from '../model/exactShape.ts';
import { shapeEdges, shapeVertices } from '../model/shape.ts';
import type { TileShape } from '../model/tile.ts';
import { APART } from '../tolerances.ts';

/**
 * Whether tiles of two groups would overlap if the moving edge came to lie against the fixed one. Never for measured groups:
 * their rounding errors add up over the tiles, and with them, tiles that belong together can reach several px into each other.
 *
 * Someone who picks an edge asks this for every other edge that is as long, so all that can be is worked out only once.
 */
export function wouldOverlap(
  index: DesignIndex,
  fixed: EdgeRef,
  moving: EdgeRef | { readonly def: TileDefId; readonly edge: EdgeIndex },
): boolean {
  const { group } = index.tile(fixed.tile);
  if (group.kind !== 'exact') return false;
  const onto = edgeInGroup(index, fixed);
  const stays = borderOf(index, group);

  if ('def' in moving) {
    const { shape } = index.def(moving.def);
    if (!isKnown(shape)) return false;
    // The copy is a group of its own, with its middle at the origin.
    const toGroup = identity<'tile', 'group'>();
    const edge = placeLine(toGroup, defined(shapeEdges(shape)[moving.edge], 'edge'));
    const comes = { tiles: [borderTile(shape, toGroup)], reach: radiusOf(shape) };
    return meets(stays, comes, ontoEdge(onto, edge));
  }

  const { group: other } = index.tile(moving.tile);
  if (other.kind !== 'exact') return false;
  const comes = borderOf(index, other);
  const place = ontoEdge(onto, edgeInGroup(index, moving));
  // Each tile of the first one is looked up among those of the second one.
  return comes.tiles.length <= stays.tiles.length
    ? meets(stays, comes, place)
    : meets(comes, stays, invert(place));
}

interface BorderTile {
  readonly shape: TileShape;
  readonly toGroup: Affine<'tile', 'group'>;
  readonly fromGroup: Affine<'group', 'tile'>;
  readonly middle: Point<'group'>;
  readonly radius: number;
}

interface Border {
  readonly tiles: readonly BorderTile[];
  /** px. The largest radius among them. */
  readonly reach: number;
}

const borderTile = (shape: TileShape, toGroup: Affine<'tile', 'group'>): BorderTile => ({
  shape,
  toGroup,
  fromGroup: invert(toGroup),
  middle: apply(toGroup, { x: 0, y: 0 }),
  radius: radiusOf(shape),
});

/** px. No corner is further from the middle of the tile. */
const radiusOf = (shape: TileShape): number => Math.max(...shapeVertices(shape).map(norm));

/** By the tiles of the group, which stay the same when it is moved or comes to the front. */
const borders = new WeakMap<ExactGroup['tiles'], Border>();

/**
 * The tiles that touch the outline of a group. If two groups overlap, some of these do: one group can only get into the other
 * through its outline. That is only so for groups whose own tiles don't overlap. In others, something can be missed.
 */
function borderOf(index: DesignIndex, { tiles, ring }: ExactGroup): Border {
  const known = borders.get(tiles);
  if (known) return known;
  const placed = tiles.map((tile) => {
    const shape = knownShapeOf(index.def(tile.def));
    return { tile, shape, edges: exactEdges(tile, shape, ring) };
  });
  // A linked edge has a partner, but nothing lies against it.
  const isFree = (edge: EdgeRef) => index.partner(edge)?.isLink !== false;
  const corners = new Set(
    placed.flatMap(({ tile: { id }, edges }) =>
      edges.flatMap(({ fromName }, i) => {
        const next = defined(edges[(i + 1) % edges.length], 'edge');
        return isFree({ tile: id, edge: edgeIndex(i, edges.length) }) ? [fromName, next.fromName] : [];
      }),
    ),
  );
  const outer = placed
    .filter(({ edges }) => edges.some(({ fromName }) => corners.has(fromName)))
    .map(({ tile, shape }) => borderTile(shape, toGroupOf(tile, shape, ring)));
  const border = { tiles: outer, reach: Math.max(...outer.map(({ radius }) => radius)) };
  borders.set(tiles, border);
  return border;
}

/** Which tiles can be near a place. */
interface Cells {
  /** px. How far the middle of a tile can be from the edge of another one that touches it, at most. */
  readonly reach: number;
  /** px */
  readonly size: number;
  /** All that are in reach of some place in the cell. So one look-up finds them. */
  readonly at: ReadonlyMap<number, readonly BorderTile[]>;
}

const known = new WeakMap<Border, Cells>();

function cellsOf(border: Border, reach: number): Cells {
  const before = known.get(border);
  if (before && before.reach >= reach) return before;
  const size = 2 * border.reach;
  const at = new Map<number, BorderTile[]>();
  for (const tile of border.tiles) {
    const { middle, radius } = tile;
    const far = radius + reach;
    for (let column = cellAt(middle.x - far, size); column <= cellAt(middle.x + far, size); column++) {
      for (let row = cellAt(middle.y - far, size); row <= cellAt(middle.y + far, size); row++) {
        const key = cellKey(column, row);
        const cell = at.get(key);
        if (cell) cell.push(tile);
        else at.set(key, [tile]);
      }
    }
  }
  const cells = { reach, size, at };
  known.set(border, cells);
  return cells;
}

const cellAt = (along: number, size: number): number => Math.floor(along / size);
/** More cells than any design has in a row. The key is still a whole number in JavaScript. */
const MAX_CELLS = 2 ** 26;
const cellKey = (column: number, row: number): number => column * MAX_CELLS + row;

/** Whether one of the tiles that come to a place overlaps one that is there. */
function meets(there: Border, comes: Border, place: Affine<'group', 'group'>): boolean {
  const { size, at } = cellsOf(there, comes.reach);
  return comes.tiles.some((tile) => {
    const middle = apply(place, tile.middle);
    const near = at.get(cellKey(cellAt(middle.x, size), cellAt(middle.y, size))) ?? [];
    return near.some(
      (other) =>
        distance(middle, other.middle) < tile.radius + other.radius &&
        shapesOverlap(other.shape, tile.shape, compose(other.fromGroup, compose(place, tile.toGroup))),
    );
  });
}

type Answers = Map<string, boolean>;
/** In a tiling, two shapes lie next to each other in the same few ways again and again. */
const answers = new WeakMap<TileShape, WeakMap<TileShape, Answers>>();

function shapesOverlap(shape: TileShape, other: TileShape, place: Affine<'tile', 'tile'>): boolean {
  const byOther = answers.get(shape) ?? new WeakMap<TileShape, Answers>();
  answers.set(shape, byOther);
  const byPlace = byOther.get(other) ?? new Map<string, boolean>();
  byOther.set(other, byPlace);
  const near = nearby(place);
  const key = `${near.a} ${near.b} ${near.e} ${near.f}`;
  let answer = byPlace.get(key);
  if (answer === undefined) {
    const corners = shapeVertices(other).map((corner) => apply(near, corner));
    answer = overlap(corners, shapeVertices(shape), APART);
    byPlace.set(key, answer);
  }
  return answer;
}

/** Rounded to far less than tiles may reach into each other, so that the same place always has the same numbers. */
function nearby({ a, b, e, f }: Affine<'tile', 'tile'>): Affine<'tile', 'tile'> {
  const [cos, sin] = [Math.round(a * 1e5) / 1e5, Math.round(b * 1e5) / 1e5];
  return { a: cos, b: sin, c: -sin, d: cos, e: Math.round(e * 100) / 100, f: Math.round(f * 100) / 100 };
}
