import type { NextStep } from './pairEnds.ts';
import { type Path, type Step, turnedRound } from './path.ts';
import type { TileStrands } from './tileStrands.ts';

/** The paths of all strips, in the order of the first strand of each, which every path runs through forwards. */
export function followStrands(tiles: readonly TileStrands[], next: NextStep): readonly Path[] {
  const used = new Set<string>();
  const key = ({ tile, strand }: Step) => `${tile.placed.id}/${strand}`;
  return tiles.flatMap((tile) =>
    tile.strands.flatMap((_, strand): readonly Path[] => {
      const start: Step = { tile, strand, reversed: false };
      if (used.has(key(start))) return [];
      const path = pathThrough(start, next);
      for (const step of path.steps) used.add(key(step));
      return [path];
    }),
  );
}

/** A closed path starts with the given strand. */
function pathThrough(start: Step, next: NextStep): Path {
  const ahead = follow(start, next);
  if (ahead.closed) return { steps: [start, ...ahead.steps], closed: true };
  const behind = follow(turnedRound(start), next);
  return { steps: [...behind.steps.map(turnedRound).reverse(), start, ...ahead.steps], closed: false };
}

/** The steps after this one, up to the end of the strip or until it comes back to this one. */
function follow(start: Step, next: NextStep): Path {
  const steps: Step[] = [];
  for (let step = next(start); step; step = next(step)) {
    if (step.tile === start.tile && step.strand === start.strand) return { steps, closed: true };
    steps.push(step);
  }
  return { steps, closed: false };
}
