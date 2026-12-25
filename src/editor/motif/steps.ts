import type { Design } from '../../core/model/design.ts';
import type { Motif } from '../../core/model/tile.ts';
import { sameContent } from '../store/editorState.ts';

/** What a step changes. */
export interface Edited {
  readonly motif: Motif;
  /** The patterns of a Custom motif that the settings are for, by their place in the list. */
  readonly selected: readonly number[];
}

/** One step for undo or redo. */
interface Step {
  /** What it goes back or on to. */
  readonly to: Edited;
  /** The design at the time of the change. If it is another one by now, that was changed later. */
  readonly on: Design;
  /** What the change was about, or null. */
  readonly setting: string | null;
  /** When it was last changed, in ms. */
  readonly at: number;
}

/** What was done to a motif before it is part of the design. The last step of `past` and the first of `future` are next. */
export interface Steps {
  readonly past: readonly Step[];
  readonly future: readonly Step[];
}

export const NO_STEPS: Steps = { past: [], future: [] };

const MAX_STEPS = 200;
/** ms between two changes of the same setting that still count as one step. */
const SAME_STEP = 1000;

/** How something is changed. */
interface Change extends Pick<Step, 'setting'> {
  /** When the pointer went down that is changing it. null if none is. */
  readonly pressedAt: number | null;
}

/**
 * With a change that was just made to `before`. Changes of the same setting are one step if they are made without letting go
 * of it, or right after each other with the keyboard.
 */
export function withStep({ past }: Steps, before: Edited, on: Design, { setting, pressedAt }: Change): Steps {
  const at = Date.now();
  const last = past.at(-1);
  const isSameStep =
    last &&
    setting !== null &&
    last.setting === setting &&
    (pressedAt === null ? at - last.at < SAME_STEP : last.at >= pressedAt) &&
    sameContent(last.on, on);
  return {
    past: isSameStep
      ? [...past.slice(0, -1), { ...last, at }]
      : [...past, { to: before, on, setting, at }].slice(-MAX_STEPS),
    future: [],
  };
}

interface Moved {
  readonly steps: Steps;
  readonly to: Edited;
}

/** null if there is no step. `now` is what redo comes back to. */
export function stepBack({ past, future }: Steps, now: Edited): Moved | null {
  const step = past.at(-1);
  if (!step) return null;
  return { steps: { past: past.slice(0, -1), future: [{ ...step, to: now }, ...future] }, to: step.to };
}

export function stepOn({ past, future }: Steps, now: Edited): Moved | null {
  const [step, ...later] = future;
  if (!step) return null;
  return { steps: { past: [...past, { ...step, to: now }], future: later }, to: step.to };
}

/**
 * Whether undo is for the motif. It is for the design if that was changed after the last step here, unless `others`, the
 * number of its steps, is 0. The same goes for redo and the next step.
 */
export const isUndoNext = ({ past }: Steps, design: Design, others: number): boolean =>
  isNext(past.at(-1), design, others);
export const isRedoNext = ({ future }: Steps, design: Design, others: number): boolean =>
  isNext(future[0], design, others);

const isNext = (step: Step | undefined, design: Design, others: number): boolean =>
  step !== undefined && (others === 0 || sameContent(step.on, design));
