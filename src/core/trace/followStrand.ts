import type { NextStep } from './pairEnds.ts';
import { type CroppedPath, type Step, turnedRound } from './path.ts';
import type { TileStrands } from './tileStrands.ts';

/** The paths of all strips, in the order of the first strand of each, which every path runs through forwards. */
export function followStrands(tiles: readonly TileStrands[], next: NextStep): readonly CroppedPath[] {
  const used = new Set<string>();
  const key = ({ tile, strand }: Step) => `${tile.placed.id}/${strand}`;
  return tiles.flatMap((tile) =>
    tile.strands.flatMap((_, strand): readonly CroppedPath[] => {
      const start: Step = { tile, strand, reversed: false };
      if (used.has(key(start))) return [];
      const path = pathThrough(start, next);
      for (const step of path.steps) used.add(key(step));
      return [path];
    }),
  );
}

/** A closed path starts with the given strand. */
function pathThrough(start: Step, next: NextStep): CroppedPath {
  const ahead = follow(start, next);
  if (ahead.end === 'closed') {
    return { steps: [start, ...ahead.steps], closed: true, isCut: { start: false, end: false } };
  }
  const behind = follow(turnedRound(start), next);
  return {
    steps: [...behind.steps.map(turnedRound).reverse(), start, ...ahead.steps],
    closed: false,
    isCut: { start: behind.end === 'cut', end: ahead.end === 'cut' },
  };
}

interface Way {
  readonly steps: readonly Step[];
  readonly end: 'closed' | 'cut' | 'open';
}

/** The steps after this one, up to the end of the strip or until it comes back to this one. */
function follow(start: Step, next: NextStep): Way {
  const steps: Step[] = [];
  let step = next(start);
  while (step && step !== 'cut') {
    if (step.tile === start.tile && step.strand === start.strand) return { steps, end: 'closed' };
    steps.push(step);
    step = next(step);
  }
  return { steps, end: step ?? 'open' };
}
