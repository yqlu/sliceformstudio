import { assertNever } from '../../core/brand.ts';
import type { WhyEmpty } from '../../core/pattern/fill.ts';
import type { TypedPairsError } from '../../core/pattern/typedEdges.ts';
import type { InferredCopies } from './inferred.ts';
import type { MotifProblem } from './problem.ts';

// What the panel for motifs says. The words in text/ are loaded with the editor, and these only with the panel.

export type DraftOutcome = 'applied' | 'closed' | 'leavesTile' | 'cannotApply' | 'deleted';

/** What became of changes to a motif that nobody applied or cancelled. `name` is that of the tile. */
export function draftMessage(outcome: DraftOutcome, name: string): string {
  const tile = name.toLowerCase();
  switch (outcome) {
    case 'applied':
      return `The new motif of the ${tile} was applied.`;
    case 'closed':
      return `The new motif of the ${tile} wasn’t applied.`;
    case 'leavesTile':
      return `The new motif of the ${tile} wasn’t applied, because some of its strands leave the tile.`;
    case 'cannotApply':
      return `Some strands leave the ${tile}. Change its motif until none is red, then apply it.`;
    case 'deleted':
      return `The ${tile} was deleted before its new motif was applied.`;
    default:
      return assertNever(outcome);
  }
}

/** What is wrong with a typed list of edges, for a tile with this many sides. */
export function typedPairsMessage(error: TypedPairsError, sides: number): string {
  switch (error.kind) {
    case 'notJson':
    case 'notAList':
      return 'This list can’t be read. Write it like [[0,1],[2,3]].';
    case 'empty':
      return 'The list is empty. Write at least one pair of edges, like [[0,1]].';
    case 'notAPair':
      return `Entry ${error.index + 1} isn’t a pair of edges. Write it like [0,1], or [0,1,true] to flip the strand.`;
    case 'notWholeNumbers':
      return `Entry ${error.index + 1} needs two whole numbers. The edges of this tile are numbered from 0 to ${sides - 1}.`;
    default:
      return assertNever(error);
  }
}

/** What is wrong with a motif and what to change. `patterns` is how many a Custom motif has. */
export function problemMessage(problem: MotifProblem, patterns: number): string {
  if (problem.motif === 'custom') {
    const names = problem.templates.map((template) => template + 1);
    const which = `${names.length === 1 ? 'pattern' : 'patterns'} ${names.join(names.length === 2 ? ' and ' : ', ')}`;
    return `The red strands ${patterns === 1 ? '' : `of ${which} `}leave the tile. Move their control points inwards, or connect other edges.`;
  }
  const { kind, motif, nearestAngle } = problem;
  const what = kind === 'leavesTile' ? 'The red strands leave the tile.' : EMPTY_REASONS[motif];
  const other = motif === 'hankin' ? 'offset' : 'depth';
  const toDo =
    nearestAngle === null ? `Change the ${other}.` : `The nearest angle that works is ${nearestAngle}°.`;
  return `${what} ${toDo}`;
}

const EMPTY_REASONS = {
  star: 'A star can’t be drawn with these values, so the tile stays empty.',
  rosette: 'A rosette can’t be drawn with these values, so the tile stays empty.',
  extendedRosette: 'At this angle there is no room for the rosette, so the tile stays empty.',
  hankin: 'At this angle some strands never meet another one, so the tile stays empty.',
} as const;

/** Which copies of an inferred tile stay empty, and why. */
export function inferredMessages({ all, empty }: InferredCopies): readonly string[] {
  if (all === 0) return ['There is no copy of this tile on the canvas yet. Join one to other tiles first.'];
  return [...empty].map(([why, count]) => {
    const one = count === 1;
    const which = all === 1 ? 'The copy on the canvas' : `${count} of ${all} copies`;
    return `${which} ${one ? 'stays' : 'stay'} empty, because ${emptyReason(why, one ? 'it' : 'them')}.`;
  });
}

function emptyReason(why: WhyEmpty, it: 'it' | 'them'): string {
  switch (why) {
    case 'noPairs':
      return `the strands around ${it} can’t be paired up. Change the motifs next to ${it}`;
    case 'leavesTile':
      return `strands that continue those around ${it} would leave the tile. Change the motifs next to ${it}`;
    case 'onEachOther':
      return `two strands would run in the same place. Change the motifs next to ${it}`;
    case 'noStrands':
      return `no strands lead to ${it}. Join ${it} to tiles that have some`;
    default:
      return assertNever(why);
  }
}
