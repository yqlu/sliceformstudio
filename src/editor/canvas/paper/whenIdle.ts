/** ms after the last change, or until it is asked again whether there is time */
const PAUSE = 250;

/**
 * Does one part after the other while nobody waits for anything, each in a pause of its own. Returns a function that stops it, for
 * when something has changed or someone has gone elsewhere.
 */
export function whenIdle(parts: readonly (() => void)[], isQuiet: () => boolean = () => true): () => void {
  let timer = 0;
  let idle = 0;
  const waiting = [...parts];
  const wait = () => {
    timer = window.setTimeout(() => {
      // Safari has it only since lately.
      if ('requestIdleCallback' in window) idle = requestIdleCallback(next);
      else next();
    }, PAUSE);
  };
  const next = () => {
    if (isQuiet()) waiting.shift()?.();
    if (waiting.length > 0) wait();
  };
  wait();
  return () => {
    clearTimeout(timer);
    if ('cancelIdleCallback' in window) cancelIdleCallback(idle);
  };
}
