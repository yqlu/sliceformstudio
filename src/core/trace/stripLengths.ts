import { defined } from '../brand.ts';
import { near, TOLERANCE } from '../geometry/numeric.ts';
import { strandLengths } from '../pattern/strand.ts';
import {
  bouncesBetween,
  crossesAtEnds,
  crossesBetween,
  entryOf,
  exitOf,
  extendedEnds,
  type Path,
  type Step,
  strandOf,
} from './path.ts';
import type { StripLengths } from './strip.ts';

/** How paper goes on from one length to the next. */
type Joint = 'slit' | 'crease' | 'straight';

/** The lengths of a strip. `extension` is in px. */
export function lengthsOfPath(path: Path, extension: number): StripLengths {
  const lengths = lengthsWithoutExtensions(path);
  const extended = extendedEnds(path);
  const crosses = crossesAtEnds(path);
  // An end that is extended without being at a crossing has its slit just before it.
  const jointAt = (end: 'start' | 'end') => (crosses[end] ? 'slit' : 'straight');
  const fromStart = extended.start ? join([[extension]], jointAt('start'), lengths) : lengths;
  return extended.end ? join(fromStart, jointAt('end'), [[extension]]) : fromStart;
}

function lengthsWithoutExtensions({ steps, closed }: Path): StripLengths {
  const [first, ...others] = steps;
  let before = defined(first, 'first strand');
  let lengths = lengthsOfStep(before);
  for (const step of others) {
    lengths = join(lengths, jointOf(before, step), lengthsOfStep(step));
    before = step;
  }
  return closed ? closeLoop(lengths, jointOf(before, defined(first, 'first strand'))) : lengths;
}

function lengthsOfStep(step: Step): StripLengths {
  const lengths = strandLengths(strandOf(step));
  return step.reversed ? lengths.map((segment) => segment.toReversed()).reverse() : lengths;
}

function jointOf(from: Step, to: Step): Joint {
  if (crossesBetween(from, to)) return 'slit';
  // Equal angles mean that a strip goes straight on across an edge, but folds back on itself if it bounces.
  if (bouncesBetween(from, to)) return 'crease';
  return near(exitOf(from).angle, entryOf(to).angle, TOLERANCE.angle) ? 'straight' : 'crease';
}

function join(before: StripLengths, joint: Joint, after: StripLengths): StripLengths {
  if (joint === 'crease') return [...before, ...after];
  const last = defined(before.at(-1), 'last segment');
  const [[length = 0, ...rest] = [], ...others] = after;
  const middle =
    joint === 'slit'
      ? [...last, length, ...rest]
      : [...last.slice(0, -1), defined(last.at(-1), 'last length') + length, ...rest];
  return [...before.slice(0, -1), middle, ...others];
}

/**
 * Goes round a loop from a crease or slit back to the same one, and then repeats the first segment as a tab to
 * glue it shut. If that would be all of the loop, one length is enough.
 *
 * `seam` is where the lengths start and end. If the strip runs straight on there, the loop starts at the next
 * crease or slit instead. Without any, the seam is marked by a crease.
 */
function closeLoop(lengths: StripLengths, seam: Joint): StripLengths {
  const [first = [], ...others] = lengths;
  const [length = 0, ...rest] = first;
  if (seam === 'straight' && rest.length > 0) {
    return closeLoop(join([rest, ...others], 'straight', [[length]]), 'slit');
  }
  if (seam === 'straight' && others.length > 0) {
    return closeLoop(join(others, 'straight', [[length]]), 'crease');
  }
  const tab = others.length > 0 ? first : [length];
  return join(lengths, seam === 'slit' ? 'slit' : 'crease', [tab]);
}
