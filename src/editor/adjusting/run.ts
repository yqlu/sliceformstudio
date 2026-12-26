import { useStore } from 'zustand/react';
import { createStore } from 'zustand/vanilla';
import type { Design } from '../../core/model/design.ts';
import { type Adjusted, type Task, withMotifs } from '../../core/optimize/adjust.ts';
import { type Adjusting, lastRun } from '../store/adjusting.ts';
import type { EditorStore } from '../store/createEditorStore.ts';
import type { EditorState } from '../store/editorState.ts';
import { sameTiles } from '../store/sameTiles.ts';
import { RUN_FAILED, STOPPED_ON_LEAVING } from '../text/relations.ts';

/** ms. Most runs are done before anybody could read that they are going on, or stop them. */
const LONG = 300;

interface Running {
  /** How many motifs have been tried so far. */
  readonly tries: number;
  readonly isLong: boolean;
}
interface WorkState {
  readonly running: Running | null;
  /** The list that a run was about which ended before it was done. null once there is another run. */
  readonly stoppedFor: Adjusting['relations'] | null;
}
const work = createStore<WorkState>(() => ({ running: null, stoppedFor: null }));
export const useWork = <T>(select: (state: WorkState) => T): T => useStore(work, select);

interface Listener {
  readonly onTries: (tries: number) => void;
  readonly onResult: (result: Adjusted) => void;
  readonly onFailure: () => void;
}
/** Starts to work on a task. Returns a function that ends that at once. */
export type Start = (task: Task, listener: Listener) => () => void;

let stopCurrent: (() => unknown) | null = null;

/** Whether anything is being worked out right now. */
export const isRunning = (): boolean => work.getState().running !== null;

/** Ends what is running, and nothing has changed. */
export function stopRun(): void {
  stopCurrent?.();
}

/**
 * Works out all relations together. If only the list has changed since the last run, it starts from the lines as they were
 * before that, so the result is the same as if the list had been like this at once.
 *
 * It belongs to one design and one list. Whatever changes either, or leaves the tool, ends it.
 */
export function startRun(store: EditorStore, start: Start): void {
  stopRun();
  const before = store.getState();
  const { design, adjusting } = before;
  const from = lastRun(adjusting, design)?.start ?? design;
  const { relations, choices } = adjusting;
  let stopWork = () => {};
  let isOver = false;
  /** False if it was over already. */
  const end = (wasStopped: boolean): boolean => {
    if (isOver) return false;
    isOver = true;
    stopWork();
    stopListening();
    clearTimeout(timer);
    stopCurrent = null;
    work.setState({ running: null, stoppedFor: wasStopped ? store.getState().adjusting.relations : null });
    return true;
  };
  const change = (now: Partial<Running>) =>
    work.setState(({ running }) => (running && !isOver ? { running: { ...running, ...now } } : {}));
  const timer = setTimeout(() => change({ isLong: true }), LONG);
  const stopListening = store.subscribe((state) => {
    if (isSameWork(state, before) || !end(true)) return;
    // Beside the canvas, the list says so. Here nobody sees that any more.
    if (state.mode.kind !== 'adjust' && state.opened === before.opened) state.say(STOPPED_ON_LEAVING);
  });
  stopCurrent = () => end(true);
  work.setState({ running: { tries: 0, isLong: false }, stoppedFor: null });
  stopWork = start(
    { design: from, relations, choices },
    {
      onTries: (tries) => change({ tries }),
      onResult: (result) => {
        if (end(false)) take(store, from, result);
      },
      onFailure: () => {
        if (end(true)) store.getState().say(RUN_FAILED, 'error');
      },
    },
  );
}

const isSameWork = (now: EditorState, before: EditorState): boolean =>
  now.mode.kind === 'adjust' &&
  sameTiles(now.design, before.design) &&
  now.adjusting.relations === before.adjusting.relations &&
  now.adjusting.choices === before.adjusting.choices;

/** One undo step, whatever it changes. */
function take(store: EditorStore, start: Design, { motifs, ...result }: Adjusted): void {
  const { design: before, adjusting, run } = store.getState();
  // What an earlier run did to a tile that this one leaves alone has to go as well.
  const changed = withMotifs(start, motifs).palette.flatMap(({ id, motif }, i) =>
    motif === before.palette[i]?.motif ? [] : [{ def: id, motif }],
  );
  if (changed.length > 0) run({ kind: 'setMotifs', motifs: changed });
  const { design: made, setAdjusting } = store.getState();
  const { relations, choices, runs } = adjusting;
  setAdjusting({ runs: [...runs, { start, before, made, relations, choices, result }] });
}
