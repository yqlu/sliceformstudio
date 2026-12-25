import { type ComponentType, useEffect, useState } from 'react';
import { editorStore } from '../store/editorStore.ts';
import { PART_MISSING } from '../text/messages.ts';

/**
 * Makes a component whose code is loaded when it is shown for the first time. It appears as soon as the code is there, while
 * React's own `lazy` waits for 300 ms. If it doesn't arrive, because there is no connection or a newer version of the site,
 * the rest of the editor goes on without it, and the next time it is shown it tries again. Call it outside of components,
 * like `lazy`.
 */
export function whenNeeded<P extends object>(
  load: () => Promise<ComponentType<P>>,
  giveUp?: () => void,
): ComponentType<P> {
  let loaded: ComponentType<P> | null = null;
  // biome-ignore lint/correctness/noComponentHookFactories: made once for each part, not while rendering
  return function WhenNeeded(props: P) {
    const [Part, setPart] = useState(() => loaded);
    useEffect(() => {
      if (loaded) return;
      load().then(
        (part) => {
          loaded = part;
          setPart(() => part);
        },
        () => {
          giveUp?.();
          editorStore.getState().say(PART_MISSING, 'error');
        },
      );
    }, []);
    return Part && <Part {...props} />;
  };
}
