import { defined, type EdgeIndex, edgeIndex, groupId, type TileDefId, tileId } from '../brand.ts';
import type { RingSize } from '../exact/ring.ts';
import { ontoEdge } from '../geometry/fit.ts';
import { isSliver, overlap } from '../geometry/overlap.ts';
import { placeLine } from '../geometry/segment.ts';
import { type Affine, apply, compose, identity, invert, type Point } from '../geometry/space.ts';
import { distance, norm } from '../geometry/vector.ts';
import type { EdgeRef, ExactGroup } from '../model/design.ts';
import { type DesignIndex, edgeInGroup, type PlacedTile } from '../model/designIndex.ts';
import { exactEdges } from '../model/exactGroup.ts';
import { knownShapeOf } from '../model/exactShape.ts';
import { shapeEdges, shapeVertices } from '../model/shape.ts';
import type { TileDef, TileShape } from '../model/tile.ts';
import { SAME, SAME_TURN } from '../tolerances.ts';
import { exactSingle } from './exactGroups.ts';

/**
 * Whether tiles of two groups would overlap if the moving edge came to lie against the fixed one. Never for measured groups:
 * their rounding errors add up over the tiles, and with them, tiles that belong together can reach several px into each other.
 * With a tolerance of 5 px, some pieces of real tilings still couldn't go back to their place.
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
    const def = index.def(moving.def);
    const copy = copyOf(def);
    if (!copy) return false;
    // Its middle is at the origin of a group of its own.
    const edge = placeLine(identity<'tile', 'group'>(), defined(shapeEdges(def.shape)[moving.edge], 'edge'));
    return meets(stays, copy, ontoEdge(onto, edge));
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

const outlineOf = (tiles: readonly BorderTile[]): Border => ({
  tiles,
  reach: Math.max(...tiles.map(({ radius }) => radius)),
});

const copies = new WeakMap<TileDef, Border | null>();

/** A copy from the palette. null if that is no exact group. */
function copyOf(def: TileDef): Border | null {
  const known = copies.get(def);
  if (known !== undefined) return known;
  const isExact = exactSingle(def, { group: groupId('copy'), tile: tileId('copy') }, identity()) !== null;
  const copy = isExact ? outlineOf([borderTile(def.shape, identity())]) : null;
  copies.set(def, copy);
  return copy;
}

/** By the list of tiles in the index, so it goes away along with that. */
const borders = new WeakMap<readonly PlacedTile[], Border>();

/**
 * The tiles that touch the outline of a group. If two groups overlap, some of these do: one group can only get into the other
 * through its outline. That is only so for groups whose own tiles don't overlap. In others, something can be missed.
 *
 * Tiles so narrow that nothing can be deep in them don't count as overlapped, and what lies behind them would never be looked
 * at. So with any of those, it is all tiles.
 */
function borderOf(index: DesignIndex, { id, ring }: ExactGroup): Border {
  const all = index.tiles(id);
  const known = borders.get(all);
  if (known) return known;
  const hasSlivers = [...new Set(all.map(({ def }) => def.shape))].some((shape) =>
    isSliver(shapeVertices(shape)),
  );
  const outer = hasSlivers ? all : alongOutline(index, all, ring);
  const border = outlineOf(outer.map(({ def, toGroup }) => borderTile(def.shape, toGroup)));
  borders.set(all, border);
  return border;
}

function alongOutline(
  index: DesignIndex,
  tiles: readonly PlacedTile[],
  ring: RingSize,
): readonly PlacedTile[] {
  const placed = tiles.flatMap((tile) =>
    'vertex0' in tile.tile ? [{ tile, edges: exactEdges(tile.tile, knownShapeOf(tile.def), ring) }] : [],
  );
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
  return placed
    .filter(({ edges }) => edges.some(({ fromName }) => corners.has(fromName)))
    .map(({ tile }) => tile);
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
  // By the larger ones of both, so that each tile is in a few cells, however long a tile next to it is.
  const size = 2 * Math.max(border.reach, reach);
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
  const key = nameOf(place);
  let answer = byPlace.get(key);
  if (answer === undefined) {
    const corners = shapeVertices(other).map((corner) => apply(place, corner));
    answer = overlap(corners, shapeVertices(shape));
    byPlace.set(key, answer);
  }
  return answer;
}

/** The same for places that only a rounding error is between. */
const nameOf = ({ a, b, e, f }: Affine<'tile', 'tile'>): string =>
  [a / SAME_TURN, b / SAME_TURN, e / SAME.place, f / SAME.place].map(Math.round).join(' ');
