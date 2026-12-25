import { defined } from '../brand.ts';
import { near } from '../geometry/numeric.ts';
import type { StrandEnd } from '../pattern/strand.ts';
import { APART, LEAST_CREASE, SAME } from '../tolerances.ts';
import {
  bouncesBetween,
  crossesAtEnds,
  crossesBetween,
  entryOf,
  exitOf,
  extendedEnds,
  lengthsOfStep,
  type Path,
  type Step,
} from './path.ts';
import type { StripLengths } from './strip.ts';

/** How paper goes on from one length to the next. A creased slit is a slit right on a crease. */
type Joint = 'slit' | 'crease' | 'creasedSlit' | 'straight';

/** The lengths of a strip. `extension` is in px. */
export function lengthsOfPath(path: Path, extension: number): StripLengths {
  const lengths = lengthsWithoutExtensions(path);
  const extended = extendedEnds(path);
  const crosses = crossesAtEnds(path);
  const [first, last] = [defined(path.steps[0], 'first strand'), defined(path.steps.at(-1), 'last strand')];
  const ends = { start: entryOf(first), end: exitOf(last) };
  // An end that is extended without being at a crossing has its slit just before it.
  const jointAt = (end: 'start' | 'end') =>
    jointWith(crosses[end], ends[end].bend !== undefined && extension > 0);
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

function jointOf(from: Step, to: Step): Joint {
  // Equal angles mean that a strip goes straight on across an edge, but folds back on itself if it bounces.
  if (bouncesBetween(from, to)) return 'crease';
  const [exit, entry] = [exitOf(from), entryOf(to)];
  const crosses = crossesBetween(from, to);
  const turns = !near(pieceAngle(exit), pieceAngle(entry), LEAST_CREASE);
  // A strip that crosses another one at an edge has no crease there, unless one of its own strands bends.
  return jointWith(crosses, turns && (!crosses || Boolean(exit.bend ?? entry.bend)));
}

function jointWith(slit: boolean, crease: boolean): Joint {
  if (slit) return crease ? 'creasedSlit' : 'slit';
  return crease ? 'crease' : 'straight';
}

const pieceAngle = ({ angle, bend }: StrandEnd): number => bend?.pieceAngle ?? angle;

function join(before: StripLengths, joint: Joint, after: StripLengths): StripLengths {
  if (joint === 'crease') return [...before, ...after];
  const last = defined(before.at(-1), 'last segment');
  if (joint === 'creasedSlit') return [...before.slice(0, -1), [...last, 0], ...after];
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
  // If there is a slit right on the crease, whichever is listed first, the loop starts behind both.
  if (length < SAME.place && (rest.length > 0 ? seam === 'crease' : seam === 'slit' && others.length > 0)) {
    return closeLoop(rest.length > 0 ? [rest, ...others] : others, 'creasedSlit');
  }
  // Two slits at one place belong together. Between them, there would be nothing to glue.
  const goesOn = [...rest, ...others.flat()].some((other) => other >= APART);
  if (length < APART && seam === 'slit' && rest.length > 0 && goesOn) {
    return closeLoop(join([rest, ...others], 'slit', [[length]]), 'slit');
  }
  // A slit right at the end of the paper would have nothing to hold on to.
  const upToCrease = defined(first.at(-1), 'last length') < SAME.place ? first.slice(0, -1) : first;
  const tab = others.length > 0 ? upToCrease : [length];
  return join(lengths, seam === 'straight' ? 'crease' : seam, [tab]);
}
