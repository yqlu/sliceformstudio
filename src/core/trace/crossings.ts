import type { TileId } from '../brand.ts';
import { defined } from '../brand.ts';
import { near, round6, sortedBy, TOLERANCE } from '../geometry/numeric.ts';
import type { Point } from '../geometry/space.ts';
import { distance, samePlace } from '../geometry/vector.ts';
import type { DesignIndex } from '../model/designIndex.ts';
import type { EdgeEnd } from '../pattern/strand.ts';
import { PointSet } from './overUnder.ts';
import { crossesBetween, strandOf } from './path.ts';
import type { StripPoint, StripSections } from './sections.ts';
import type { TileStrands } from './tileStrands.ts';

type CrossingPoint = Extract<StripPoint, { readonly kind: 'end' | 'crossing' }>;

/** A strip where it crosses others. */
export interface Stop {
  /** Position of the strip in the list. */
  readonly strip: number;
  /** One, or two at an edge between tiles: where the strip leaves one tile and where it enters the other. */
  readonly points: readonly CrossingPoint[];
  /** A loop with an odd number of crossings comes back to the first one on the other level, so it is on both. */
  readonly over: boolean;
  readonly under: boolean;
}

/**
 * px. Ends that are further apart are not at one place of a crop line. Strands count as crossing there within
 * 0.001 of the line, which is this much if the line is 10000 px long.
 */
const CROP_LINE_REACH = 10;

/** Tells which strips cross each other where. Goes by strands and not by position: tiles can overlap. */
export class Crossings {
  readonly #index: DesignIndex;
  readonly #tiles: ReadonlyMap<TileId, TileStrands>;
  /** Strip by strip, in order. */
  readonly stops: readonly Stop[];
  readonly #byPoint: ReadonlyMap<string, Stop>;

  constructor(index: DesignIndex, tiles: ReadonlyMap<TileId, TileStrands>, strips: readonly StripSections[]) {
    this.#index = index;
    this.#tiles = tiles;
    this.stops = strips.flatMap(stopsAlong);
    this.#byPoint = new Map(
      this.stops.flatMap((stop) => stop.points.map((point) => [keyOf(point), stop] as const)),
    );
  }

  at(point: StripPoint): Stop | undefined {
    return isCrossingPoint(point) ? this.#byPoint.get(keyOf(point)) : undefined;
  }

  /** The others at the same place, nearest first. More than one if more than two strips meet at an edge. */
  across(stop: Stop): readonly Stop[] {
    const point = defined(stop.points[0], 'point of a stop');
    const keys = point.kind === 'crossing' ? otherSide(point) : this.#endsAt(point);
    const stops = keys.flatMap((key) => this.#byPoint.get(key) ?? []);
    return [...new Set(stops)].filter((other) => other !== stop);
  }

  /** The strand ends at the place of this one. On a joined edge, they can be in either tile. */
  #endsAt({ tile, end }: Extract<StripPoint, { readonly kind: 'end' }>): readonly string[] {
    const { edge, proportion } = end;
    if (edge === null) return onCropLine(tile, end);
    const partner = this.#index.partner({ tile: tile.placed.id, edge })?.edge;
    const other = partner && defined(this.#tiles.get(partner.tile), 'joined tile');
    return [
      ...onEdge(tile, tile.ends[edge], proportion),
      // Joined edges run in opposite directions.
      ...(other ? onEdge(other, other.ends[partner.edge], 1 - proportion) : []),
    ];
  }
}

const isCrossingPoint = (point: StripPoint | undefined): point is CrossingPoint =>
  point?.kind === 'end' || point?.kind === 'crossing';

/** In order along the strip. A closed one starts with its first crossing and comes back to it at the end. */
function stopsAlong({ strip, path: { steps }, sections }: StripSections, position: number): readonly Stop[] {
  const { closed, extended, startsOver } = strip;
  const crossesInside = steps.some((step) => strandOf(step).crossings.length > 0);
  const crossesAtEdge = steps.some((step, i) =>
    crossesBetween(defined(steps.at(i - 1), 'step before'), step),
  );
  if (closed && !crossesInside && !crossesAtEdge) return [];

  const [start, end] = [sections[0]?.[0], sections.at(-1)?.at(-1)];
  const between = sections.slice(1).map((section, i) => [sections[i]?.at(-1), section[0]]);
  const places = closed
    ? [[end, start], ...between]
    : [...(extended.start ? [[start]] : []), ...between, ...(extended.end ? [[end]] : [])];
  const comesBackTurned = closed && places.length % 2 === 1;
  return places.map((points, i) => {
    const over = startsOver === (i % 2 === 0);
    const isBoth = comesBackTurned && i === 0;
    return {
      strip: position,
      points: [...new Set(points.filter(isCrossingPoint))],
      over: over || isBoth,
      under: !over || isBoth,
    };
  });
}

/**
 * The places where strips cross that are on the same level there, so that the paper can't be put together. Each
 * place once, as a point of the group.
 */
export function findConflicts(crossings: Crossings): readonly Point<'group'>[] {
  const conflicts = new PointSet();
  const done = new Set<Stop>();
  for (const stop of crossings.stops) {
    done.add(stop);
    const others = crossings.across(stop).filter((other) => !done.has(other));
    const [place] = stop.points;
    if (!place || !others.some((other) => (stop.over && other.over) || (stop.under && other.under))) continue;
    if (!conflicts.has(place.at)) conflicts.add([place.at]);
  }
  return conflicts.points;
}

const endKey = (tile: TileStrands, strand: number, atStart: boolean) =>
  `${tile.placed.id}/${strand}/${atStart ? 'start' : 'end'}`;
const crossingKey = (tile: TileStrands, strand: number, crossing: number) =>
  `${tile.placed.id}/${strand}/${crossing}`;

const keyOf = (point: CrossingPoint) =>
  point.kind === 'end'
    ? endKey(point.tile, point.strand, point.atStart)
    : crossingKey(point.tile, point.strand, point.crossing);

/** The same crossing as a point of the other strand, which can be another part of the same one. */
function otherSide({
  tile,
  strand,
  crossing,
}: Extract<StripPoint, { readonly kind: 'crossing' }>): readonly string[] {
  const { point, other } = defined(tile.strands[strand]?.crossings[crossing], 'crossing');
  const candidates = defined(tile.strands[other], 'other strand').crossings.flatMap((o, i) =>
    o.other === strand && !(other === strand && i === crossing)
      ? [{ i, away: distance(o.point, point) }]
      : [],
  );
  const [nearest] = sortedBy(candidates, ({ away }) => away);
  return nearest ? [crossingKey(tile, other, nearest.i)] : [];
}

function onEdge(tile: TileStrands, ends: readonly EdgeEnd[] = [], proportion: number): readonly string[] {
  const away = (end: EdgeEnd) => Math.abs(end.proportion - proportion);
  const here = ends.filter((end) => near(end.proportion, proportion, TOLERANCE.proportion));
  return sortedBy(here, (end) => round6(away(end))).map(({ strand, atStart }) =>
    endKey(tile, strand, atStart),
  );
}

function onCropLine(
  tile: TileStrands,
  { proportion, point }: Extract<StripPoint, { readonly kind: 'end' }>['end'],
): readonly string[] {
  const here = tile.strands.flatMap(({ start, end }, strand) =>
    [start, end].flatMap((other, i) =>
      other.edge === null &&
      near(other.proportion, proportion, TOLERANCE.proportion) &&
      samePlace(other.point, point, CROP_LINE_REACH)
        ? [{ key: endKey(tile, strand, i === 0), away: distance(other.point, point) }]
        : [],
    ),
  );
  return sortedBy(here, ({ away }) => round6(away)).map(({ key }) => key);
}
