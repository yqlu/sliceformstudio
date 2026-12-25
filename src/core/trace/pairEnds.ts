import { defined } from '../brand.ts';
import { near } from '../geometry/numeric.ts';
import type { EdgeRef, Join } from '../model/design.ts';
import { type EdgeEnd, hasAngle } from '../pattern/strand.ts';
import { SAME } from '../tolerances.ts';
import { exitOf, type Step, turnedRound } from './path.ts';
import type { TileStrands } from './tileStrands.ts';

/** The strand that a strip goes on in after a step. 'cut' if a crop took it away, and undefined where the strip ends anyway. */
export type NextStep = (step: Step) => Step | 'cut' | undefined;

interface TileEnd extends EdgeEnd {
  readonly tile: TileStrands;
}
type Pair = readonly [TileEnd, TileEnd];

/**
 * Pairs up the strand ends on joined edges, one edge at a time. Every end is in one pair at most, so every
 * strand is in exactly one strip, wherever one starts to follow it.
 *
 * Ends are paired as they were before cropping. If one of a pair was cropped away, the strip ends at the other.
 */
export function pairStrandEnds(joins: readonly Join[], tiles: readonly TileStrands[]): NextStep {
  const byId = new Map(tiles.map((tile) => [tile.placed.id, tile]));
  const endsOn = (edge: EdgeRef): readonly TileEnd[] => {
    const tile = defined(byId.get(edge.tile), 'joined tile');
    const ends = defined(tile.endsBeforeCropping[edge.edge], 'joined edge');
    return ends.filter(hasAngle).map((end) => ({ ...end, tile }));
  };
  const next = new Map<string, Step | 'cut'>();
  for (const { a, b } of joins) {
    const [here, there] = [endsOn(a), endsOn(b)];
    const across = pairsAcross(here, there);
    const paired = new Set(across.flat());
    const isLeft = (end: TileEnd) => !paired.has(end);
    const pairs = [...across, ...bounces(here.filter(isLeft)), ...bounces(there.filter(isLeft))];
    for (const [one, other] of pairs) {
      const [step, back] = [enteringAt(one), enteringAt(other)];
      if (step) next.set(entryKey(step), back ?? 'cut');
      if (back) next.set(entryKey(back), step ?? 'cut');
    }
  }
  return (step) => (exitOf(step).edge === null ? 'cut' : next.get(entryKey(turnedRound(step))));
}

/** Names the strand end at which a step enters. */
const entryKey = ({ tile, strand, reversed }: Step) => `${tile.placed.id}/${strand}/${reversed}`;

/** Undefined if that part of the strand was cropped away. */
function enteringAt({ tile, strand, atStart }: TileEnd): Step | undefined {
  const cut = tile.strands.findIndex(
    ({ source, start, end }) => source === strand && (atStart ? start : end).edge !== null,
  );
  return cut < 0 ? undefined : { tile, strand: cut, reversed: !atStart };
}

/** Pairs of ends at the same place that find each other the nearest by angle. */
const pairsAcross = (here: readonly TileEnd[], there: readonly TileEnd[]): readonly Pair[] =>
  here.flatMap((end): readonly Pair[] => {
    const match = nearestAngle(there, end);
    return match && nearestAngle(here, match) === end ? [[end, match]] : [];
  });

/** Joined edges run in opposite directions, so proportion p on one is 1 - p on the other. */
function nearestAngle(ends: readonly TileEnd[], across: TileEnd): TileEnd | null {
  let best: TileEnd | null = null;
  for (const end of ends) {
    if (!near(end.proportion, 1 - across.proportion, SAME.proportion)) continue;
    if (!best || Math.abs(end.angle - across.angle) < Math.abs(best.angle - across.angle)) best = end;
  }
  return best;
}

/** Ends without a match across the edge go on in each other, if there are two at the same place. */
function bounces(ends: readonly TileEnd[]): readonly Pair[] {
  const pairs: Pair[] = [];
  const left = [...ends];
  for (let end = left.shift(); end; end = left.shift()) {
    const { proportion } = end;
    const partner = left.findIndex((other) => near(other.proportion, proportion, SAME.proportion));
    const [other] = partner < 0 ? [] : left.splice(partner, 1);
    if (other) pairs.push([end, other]);
  }
  return pairs;
}
