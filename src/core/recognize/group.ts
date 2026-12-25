import { defined, err, ok, type Result, type TileDefId, type TileId } from '../brand.ts';
import { ringOf } from '../exact/cyclotomicRing.ts';
import { commonSize, type RingSize, rotationStep } from '../exact/ring.ts';
import { bestFit } from '../geometry/fit.ts';
import { vertexMean } from '../geometry/polygon.ts';
import { apply, compose } from '../geometry/space.ts';
import { distance } from '../geometry/vector.ts';
import type { EdgeRef, ExactGroup, Join, MeasuredGroup } from '../model/design.ts';
import { edgeKey } from '../model/designIndex.ts';
import {
  type ExactEdge,
  type ExactPlace,
  exactEdges,
  matchEdges,
  placeAgainst,
  pointInGroup,
} from '../model/exactGroup.ts';
import { type KnownShape, sizeOfShape } from '../model/exactShape.ts';
import type { Reading } from './shape.ts';
import type { TileProblem, TileReading, TileReadings } from './tile.ts';

/** px. How far any vertex may move when a group gets exact positions, which is 0.07 mm on paper. */
const GROUP_TOLERANCE = 0.25;
/**
 * How much farther a vertex may move for every px that it is away from the middle of its group.
 *
 * Corrections of shapes add up: 1.62 for φ makes such sides 0.12% too long, and tiles that were joined one by one are
 * off by about as much again. Designs like that are what exact positions are for. Nothing but the size of the whole
 * changes a little, because each tile keeps its shape within SHAPE_TOLERANCE and the joins stay the same.
 */
const TOLERANCE_PER_PX = 0.0025;

/** Why a group keeps measured positions. */
export type MeasuredReason =
  | {
      readonly kind: 'unknownShape';
      readonly tiles: readonly { readonly def: TileDefId; readonly problem: TileProblem }[];
    }
  /** It would take too many numbers to write down a place. */
  | { readonly kind: 'ringTooLarge' }
  /** Not all tiles are connected by planar joins. */
  | { readonly kind: 'notConnected' }
  /** These joined edges don't lie on each other exactly. */
  | { readonly kind: 'gaps'; readonly joins: readonly Join[] }
  /** Several edges run from the same place to the same place, so it isn't clear which ones are joined. */
  | { readonly kind: 'stacked'; readonly edges: readonly EdgeRef[] }
  /** These edges lie on each other and are not joined, or only by a join that isn't planar. */
  | { readonly kind: 'notJoined'; readonly joins: readonly Join[] }
  /** A vertex would move by this many px, which is too much for where it is. */
  | { readonly kind: 'moved'; readonly by: number };

export interface RebuiltGroup {
  readonly result: Result<ExactGroup, MeasuredReason>;
  /** What the tiles were taken for. */
  readonly readings: ReadonlyMap<TileDefId, TileReading>;
}

const MAX_TRIES = 50;

/**
 * Gives a group exact positions, with the most likely shapes that fit together. Shapes that are `certain` stay as they
 * are. If no choice fits, the result is about the first one. A choice that moves vertices by more than GROUP_TOLERANCE
 * only counts if all others do as well.
 */
export function rebuildGroup(
  group: MeasuredGroup,
  options: ReadonlyMap<TileDefId, Result<TileReadings, TileProblem>>,
  certain: ReadonlyMap<TileDefId, TileReading>,
): RebuiltGroup {
  let choices: readonly ReadonlyMap<TileDefId, TileReading>[] = [new Map()];
  const unknown: { readonly def: TileDefId; readonly problem: TileProblem }[] = [];
  for (const def of new Set(group.tiles.map((tile) => tile.def))) {
    const known = certain.get(def);
    const read = known ? ok([known]) : defined(options.get(def), 'reading');
    if (!read.ok) {
      unknown.push({ def, problem: read.error });
      continue;
    }
    choices = choices
      .flatMap((choice) => read.value.map((reading) => new Map([...choice, [def, reading]])))
      .slice(0, MAX_TRIES);
  }
  const [first = new Map(), ...others] = choices;
  if (unknown.length > 0) return { result: err({ kind: 'unknownShape', tiles: unknown }), readings: first };
  let best = { found: putTogether(group, first), readings: first };
  for (const readings of others) {
    if (hardlyMoves(best.found)) break;
    const found = putTogether(group, readings);
    if (hardlyMoves(found) || (found.ok && !best.found.ok)) best = { found, readings };
  }
  const { found, readings } = best;
  return { result: found.ok ? ok(found.value.group) : found, readings };
}

interface Assembled {
  readonly group: ExactGroup;
  /** px. How far the vertex that moves the most is from where it was. */
  readonly moved: number;
}

const hardlyMoves = (found: Result<Assembled, MeasuredReason>): boolean =>
  found.ok && found.value.moved <= GROUP_TOLERANCE;

/** Puts the tiles together again, by following the joins from the first one. The group stays where it was. */
function putTogether(
  { id, toCanvas, tiles, planarJoins, nonPlanarJoins }: MeasuredGroup,
  readings: ReadonlyMap<TileDefId, Reading>,
): Result<Assembled, MeasuredReason> {
  const readingOf = (def: TileDefId) => defined(readings.get(def), 'reading');
  const ring = commonSize([...new Set(tiles.map(({ def }) => readingOf(def).shape))].map(sizeOfShape));
  if (!ring) return err({ kind: 'ringTooLarge' });

  const shapes = new Map(tiles.map((tile) => [tile.id, readingOf(tile.def).shape]));
  const places = placeTiles(tiles[0]?.id, shapes, planarJoins, ring);
  if (places.size < tiles.length) return err({ kind: 'notConnected' });

  const placed = tiles.map((tile) => {
    const place = defined(places.get(tile.id), 'place');
    return { ...tile, place, edges: exactEdges(place, readingOf(tile.def).shape, ring) };
  });
  const edgesOf = new Map(placed.map((tile) => [tile.id, tile.edges]));
  const edgeAt = ({ tile, edge }: EdgeRef) => defined(edgesOf.get(tile)?.[edge], 'joined edge');
  const gaps = planarJoins.filter(({ a, b }) => !lieExactly(edgeAt(a), edgeAt(b), ring));
  if (gaps.length > 0) return err({ kind: 'gaps', joins: gaps });
  const { joins, stacked } = matchEdges(placed);
  if (stacked.length > 0) return err({ kind: 'stacked', edges: stacked });
  if (joins.length > planarJoins.length) {
    const known = new Set(planarJoins.flatMap(({ a, b }) => [edgeKey(a), edgeKey(b)]));
    return err({ kind: 'notJoined', joins: joins.filter(({ a }) => !known.has(edgeKey(a))) });
  }

  const exact = placed.flatMap(({ edges }) => edges.map(({ from }) => pointInGroup(from, ring)));
  const saved = placed.flatMap(({ def, toGroup }) =>
    readingOf(def).measured.map((vertex) => apply(toGroup, vertex)),
  );
  const { place, farthest } = bestFit(exact, saved);
  const middle = vertexMean(saved);
  const tooFar = saved
    .map((vertex, i) => ({ vertex, by: distance(vertex, apply(place, defined(exact[i], 'vertex'))) }))
    .filter(({ vertex, by }) => by > GROUP_TOLERANCE + TOLERANCE_PER_PX * distance(vertex, middle));
  if (tooFar.length > 0)
    return err({ kind: 'moved', by: tooFar.reduce((most, { by }) => Math.max(most, by), 0) });
  const group: ExactGroup = {
    kind: 'exact',
    id,
    ring,
    toCanvas: compose(toCanvas, place),
    tiles: placed.map(({ id: tile, def, ownStrands, place: { rotation, vertex0 } }) => ({
      id: tile,
      def,
      rotation,
      vertex0,
      ...(ownStrands ? { ownStrands } : {}),
    })),
    nonPlanarJoins,
  };
  return ok({ group, moved: farthest });
}

/** Starts with one tile and puts every other one against a tile that it is joined to. */
function placeTiles(
  first: TileId | undefined,
  shapes: ReadonlyMap<TileId, KnownShape>,
  joins: readonly Join[],
  ring: RingSize,
): ReadonlyMap<TileId, ExactPlace> {
  const joinsOf = new Map<TileId, (readonly [EdgeRef, EdgeRef])[]>();
  for (const { a, b } of joins) {
    for (const [mine, other] of [[a, b] as const, [b, a] as const]) {
      const known = joinsOf.get(mine.tile);
      if (known) known.push([mine, other]);
      else joinsOf.set(mine.tile, [[mine, other]]);
    }
  }
  const places = new Map<TileId, ExactPlace>();
  if (first) places.set(first, { rotation: rotationStep(0, ring.order), vertex0: ringOf(ring.order).zero });
  // A Map can grow while it is being walked, and new members are visited too.
  for (const [tile, place] of places) {
    const edges = exactEdges(place, defined(shapes.get(tile), 'shape'), ring);
    for (const [mine, other] of joinsOf.get(tile) ?? []) {
      if (places.has(other.tile)) continue;
      const against = defined(edges[mine.edge], 'joined edge');
      const shape = defined(shapes.get(other.tile), 'shape');
      places.set(other.tile, placeAgainst(against, shape, other.edge, ring));
    }
  }
  return places;
}

function lieExactly(a: ExactEdge, b: ExactEdge, { order }: RingSize): boolean {
  const ring = ringOf(order);
  return ring.equals(a.from, b.to) && ring.equals(a.to, b.from);
}
