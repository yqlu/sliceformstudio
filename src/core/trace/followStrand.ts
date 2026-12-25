import type { EdgeIndex, TileId } from '../brand.ts';
import { defined } from '../brand.ts';
import { near, TOLERANCE } from '../geometry/numeric.ts';
import type { EdgeRef } from '../model/design.ts';
import type { DesignIndex } from '../model/designIndex.ts';
import { type EdgeEnd, sameEnd } from '../pattern/strand.ts';
import { exitOf, type Path, type Step, turnedRound } from './path.ts';
import type { TileStrands } from './tileStrands.ts';

const strandKey = (tile: TileStrands, strand: number) => `${tile.placed.id}/${strand}`;

/** Follows strands from tile to tile. Remembers which strands already belong to a strip. */
export class StrandFollower {
  readonly #index: DesignIndex;
  readonly #tiles: ReadonlyMap<TileId, TileStrands>;
  readonly #claimed = new Set<string>();

  constructor(index: DesignIndex, tiles: readonly TileStrands[]) {
    this.#index = index;
    this.#tiles = new Map(tiles.map((tile) => [tile.placed.id, tile]));
  }

  claim(path: Path): void {
    for (const { tile, strand } of path.steps) this.#claimed.add(strandKey(tile, strand));
  }
  isClaimed(tile: TileStrands, strand: number): boolean {
    return this.#claimed.has(strandKey(tile, strand));
  }

  /** The whole path that a strand is part of. A closed one starts with this strand. */
  pathThrough(tile: TileStrands, strand: number): Path {
    const start: Step = { tile, strand, reversed: false };
    const visited = new Set([strandKey(tile, strand)]);
    const ahead = this.#follow(start, visited);
    if (ahead.closed) return { steps: [start, ...ahead.steps], closed: true };
    const behind = this.#follow(turnedRound(start), visited);
    return { steps: [...behind.steps.map(turnedRound).reverse(), start, ...ahead.steps], closed: false };
  }

  #follow(start: Step, visited: Set<string>): Path {
    const steps: Step[] = [];
    let current = start;
    for (;;) {
      const next = this.#next(current, start, visited);
      if (!next) return { steps, closed: false };
      if (next.tile === start.tile && next.strand === start.strand) return { steps, closed: true };
      visited.add(strandKey(next.tile, next.strand));
      steps.push(next);
      current = next;
    }
  }

  #next(step: Step, start: Step, visited: ReadonlySet<string>): Step | null {
    const { edge } = exitOf(step);
    // Strips end at crop lines.
    if (edge === null) return null;
    const { tile } = step;
    const partner = this.#index.partner({ tile: tile.placed.id, edge });
    if (!partner) return null;

    const own = defined(
      endsOn(tile, edge).find((end) => end.strand === step.strand),
      'strand on its own edge',
    );
    const other = defined(this.#tiles.get(partner.edge.tile), 'joined tile');
    const match = matchAcross(own, tile, edge, other, partner.edge);
    // Where the matching strand was cropped away, the strip ends.
    if (match === 'cropped') return null;
    /** Each end of a strand is used once. The first strand is entered again when a loop closes. */
    const isFree = (candidate: Step) => {
      const key = strandKey(candidate.tile, candidate.strand);
      if (candidate.tile === start.tile && candidate.strand === start.strand) {
        return candidate.reversed === start.reversed;
      }
      return !this.#claimed.has(key) && !visited.has(key);
    };
    if (match) {
      // A strand that another strip bounced into is taken. The legacy app fails there.
      const across = enter(other, partner.edge.edge, match);
      return isFree(across) ? across : null;
    }

    const bounce = endsOn(tile, edge).find(
      (end) =>
        end.strand !== step.strand &&
        near(end.proportion, own.proportion, TOLERANCE.proportion) &&
        isFree(enter(tile, edge, end)),
    );
    return bounce ? enter(tile, edge, bounce) : null;
  }
}

const endsOn = (tile: TileStrands, edge: EdgeIndex): readonly EdgeEnd[] =>
  defined(tile.ends[edge], 'ends on an edge');

const enter = (tile: TileStrands, edge: EdgeIndex, { strand }: EdgeEnd): Step => ({
  tile,
  strand,
  reversed: defined(tile.strands[strand], 'strand').start.edge !== edge,
});

/**
 * The strand that a strip continues in on the other side of an edge: the one there with the nearest angle, if
 * that one also finds this strand the nearest.
 */
function matchAcross(
  own: EdgeEnd,
  tile: TileStrands,
  edge: EdgeIndex,
  other: TileStrands,
  otherEdge: EdgeRef,
): EdgeEnd | 'cropped' | null {
  const wanted = nearestAngle(defined(other.endsBeforeCropping[otherEdge.edge], 'ends on an edge'), own);
  if (!wanted) return null;
  const match = endsOn(other, otherEdge.edge).find((end) => sameEnd(end, wanted));
  if (!match) return 'cropped';
  return nearestAngle(endsOn(tile, edge), match)?.strand === own.strand ? match : null;
}

/** Joined edges run in opposite directions, so proportion p on one is 1 - p on the other. */
function nearestAngle(ends: readonly EdgeEnd[], across: EdgeEnd): EdgeEnd | null {
  let best: EdgeEnd | null = null;
  for (const end of ends) {
    if (!near(end.proportion, 1 - across.proportion, TOLERANCE.proportion)) continue;
    if (!best || Math.abs(end.angle - across.angle) < Math.abs(best.angle - across.angle)) best = end;
  }
  return best;
}
