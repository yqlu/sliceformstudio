import { useStore } from 'zustand/react';
import { createStore } from 'zustand/vanilla';
import type { Design } from '../../core/model/design.ts';
import { type Adjusted, type Task, withMotifs } from '../../core/optimize/adjust.ts';
import { lastRun } from '../store/adjusting.ts';
import type { EditorStore } from '../store/createEditorStore.ts';
import type { EditorState } from '../store/editorState.ts';
import { sameTiles } from '../store/sameTiles.ts';
import type { Report } from './worker.ts';
// Its code is a part of this file, so that a new one can start without a connection too.
import AdjustWorker from './worker.ts?worker&inline';

interface Running {
  /** How many motifs have been tried so far. */
  readonly tries: number;
}
interface WorkState {
  readonly running: Running | null;
  /** The last run ended before it was done. */
  readonly wasStopped: boolean;
}
const work = createStore<WorkState>(() => ({ running: null, wasStopped: false }));
export const useWork = <T>(select: (state: WorkState) => T): T => useStore(work, select);

interface Listener {
  readonly onTries: (tries: number) => void;
  readonly onResult: (result: Adjusted) => void;
  readonly onFailure: () => void;
}
/** Starts to work on a task. Returns a function that ends that at once. */
export type Start = (task: Task, listener: Listener) => () => void;

const inWorker: Start = (task, { onTries, onResult, onFailure }) => {
  const worker = new AdjustWorker();
  worker.onmessage = ({ data }: MessageEvent<Report>) =>
    'result' in data ? onResult(data.result) : onTries(data.tries);
  worker.onerror = onFailure;
  worker.postMessage(task);
  return () => worker.terminate();
};

let stopCurrent: (() => void) | null = null;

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
export function startRun(store: EditorStore, start: Start = inWorker): void {
  stopRun();
  const before = store.getState();
  const { design, adjusting } = before;
  const from = lastRun(adjusting, design)?.start ?? design;
  const { relations, choices } = adjusting;
  const end = (wasStopped: boolean) => {
    stopWork();
    stopListening();
    stopCurrent = null;
    work.setState({ running: null, wasStopped });
  };
  work.setState({ running: { tries: 0 }, wasStopped: false });
  const stopListening = store.subscribe((state) => {
    if (!isSameWork(state, before)) end(true);
  });
  const stopWork = start(
    { design: from, relations, choices },
    {
      onTries: (tries) => work.setState({ running: { tries } }),
      onResult: (result) => {
        end(false);
        take(store, from, result);
      },
      onFailure: () => end(true),
    },
  );
  stopCurrent = () => end(true);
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
