import { defined } from '../brand.ts';
import { near, TOLERANCE } from '../geometry/numeric.ts';
import { strandLengths } from '../pattern/strand.ts';
import { entryOf, exitOf, jointBetween, type Path, type Step, strandOf } from './path.ts';
import type { StripLengths } from './strip.ts';

const lengthsOfStep = (step: Step): number[][] => {
  const lengths = strandLengths(strandOf(step)).map((segment) => [...segment]);
  return step.reversed ? lengths.map((segment) => segment.reverse()).reverse() : lengths;
};

/**
 * The lengths of a strip without its extensions. There are three ways to join two strands: a slit if they
 * cross another strip there, nothing if the strip runs straight on, and a crease if it turns.
 */
export function lengthsOfPath({ steps, closed }: Path): StripLengths {
  const first = defined(steps[0], 'first strand');
  const segments = lengthsOfStep(first);
  steps.slice(1).forEach((step, i) => {
    const before = defined(steps[i], 'strand before');
    const [next = [], ...rest] = lengthsOfStep(step);
    const last = defined(segments.at(-1), 'segment');
    if (jointBetween(before, step).crossesOnLeaving) {
      last.push(...next);
    } else if (near(exitOf(before).angle, entryOf(step).angle, TOLERANCE.angle)) {
      const [length = 0, ...others] = next;
      last.push(defined(last.pop(), 'length') + length, ...others);
    } else {
      segments.push(next);
    }
    segments.push(...rest);
  });
  if (!closed) return segments;
  const seam = jointBetween(defined(steps.at(-1), 'last strand'), first);
  return withTab(segments, seam.crossesOnEntering);
}

/**
 * Repeats the first segment of a closed strip at the end, as a tab to glue the loop shut.
 *
 * Legacy quirk: if the strip runs straight on where it closes, there is a crease at the tab that shouldn't be
 * there, and a strip without any creases comes out twice as long. To fix it, start the loop at a crease or
 * crossing.
 */
function withTab(segments: StripLengths, crossingAtSeam: boolean): StripLengths {
  const tab = defined(segments[0], 'first segment');
  if (!crossingAtSeam) return [...segments, tab];
  return [...segments.slice(0, -1), [...defined(segments.at(-1), 'last segment'), ...tab]];
}
