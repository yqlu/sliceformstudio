import { type ComponentType, type ReactNode, useEffect, useState } from 'react';
import { editorStore } from '../store/editorStore.ts';
import { PART_MISSING } from '../text/messages.ts';
import { addPart } from './loadAhead.ts';

/**
 * Makes a component whose code is loaded once the editor is there, or when it is shown before that. It then appears as soon
 * as the code is there, while React's own `lazy` waits for 300 ms. If it doesn't arrive, because there is no connection or a
 * newer version of the site, the rest of the editor goes on without it, and the next time it is shown it tries again. Call
 * it outside of components, like `lazy`. `meanwhile` keeps the place of something that others lie beside. What is large and that
 * many never open isn't loaded ahead.
 */
export function whenNeeded<P extends object>(
  load: () => Promise<ComponentType<P>>,
  giveUp?: () => void,
  meanwhile: ReactNode = null,
  isLoadedAhead = true,
): ComponentType<P> {
  let loaded: ComponentType<P> | null = null;
  const loadOnce = async () => {
    loaded ??= await load();
    return loaded;
  };
  if (isLoadedAhead) addPart(loadOnce);
  // biome-ignore lint/correctness/noComponentHookFactories: made once for each part, not while rendering
  return function WhenNeeded(props: P) {
    const [Part, setPart] = useState(() => loaded);
    useEffect(() => {
      if (loaded) return;
      loadOnce().then(
        (part) => setPart(() => part),
        () => {
          giveUp?.();
          editorStore.getState().say(PART_MISSING, 'error');
        },
      );
    }, []);
    return Part ? <Part {...props} /> : meanwhile;
  };
}
