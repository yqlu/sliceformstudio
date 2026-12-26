import { type Adjusted, adjustSteps, type Task } from '../../core/optimize/adjust.ts';

/** What the page hears from a run. */
export type Report = { readonly tries: number } | { readonly result: Adjusted };

/** ms between two reports. */
const PAUSE = 100;

// The page would be frozen for as long as this takes. It ends the whole worker if someone stops the run.
self.onmessage = ({ data }: MessageEvent<Task>) => {
  const report = (message: Report) => self.postMessage(message);
  let last = performance.now();
  let tries = 0;
  const steps = adjustSteps(data);
  let step = steps.next();
  for (; !step.done; step = steps.next()) {
    tries += 1;
    const now = performance.now();
    if (now - last < PAUSE) continue;
    last = now;
    report({ tries });
  }
  report({ result: step.value });
};
