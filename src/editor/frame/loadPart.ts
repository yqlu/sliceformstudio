import { type ComponentType, useEffect } from 'react';
import { editorStore } from '../store/editorStore.ts';
import { PART_MISSING } from '../text/messages.ts';

/**
 * For `lazy`: a part of the editor that is loaded when it is needed. If it doesn't arrive, because there is no connection or
 * a newer version of the site, everything else goes on without it.
 */
export async function loadPart<P>(part: Promise<ComponentType<P>>): Promise<{ default: ComponentType<P> }> {
  return { default: await part.catch(() => Missing) };
}

function Missing(): null {
  useEffect(() => {
    const { showDialog, say } = editorStore.getState();
    showDialog(null);
    say(PART_MISSING, 'error');
  }, []);
  return null;
}
