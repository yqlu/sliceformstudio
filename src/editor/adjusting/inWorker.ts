import type { Start } from './run.ts';
import type { Report } from './worker.ts';
// Its code is a part of this file, so that a new one can start without a connection too.
import AdjustWorker from './worker.ts?worker&inline';

/** Works beside the page, which stays usable. Stopping ends the whole worker, and each run has one of its own. */
export const inWorker: Start = (task, { onTries, onResult, onFailure }) => {
  const worker = new AdjustWorker();
  worker.onmessage = ({ data }: MessageEvent<Report>) => {
    if ('result' in data) onResult(data.result);
    else onTries(data.tries);
  };
  worker.onerror = (event) => {
    event.preventDefault();
    onFailure();
  };
  worker.postMessage(task);
  return () => worker.terminate();
};
