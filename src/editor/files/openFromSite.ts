import type { Design } from '../../core/model/design.ts';
import { editorStore } from '../store/editorStore.ts';
import { type LoadError, loadMessage } from '../text/messages.ts';
import { loadReader, readDesign } from './readDesign.ts';

/**
 * Loads a design that is part of the site and passes it on, or says why it can't. Does neither if another design was
 * opened or asked for in the meantime.
 */
export async function openFromSite(
  name: string,
  url: string | null,
  open: (design: Design) => void | Promise<void>,
): Promise<void> {
  const { setOpening, say } = editorStore.getState();
  const isWanted = () => editorStore.getState().opening === name;
  setOpening(name);
  // At the same time as the code that reads it.
  const [file] = await Promise.all([load(url), loadReader()]);
  if (!isWanted()) return;
  if ('error' in file) say(loadMessage(file.error, name), 'error');
  else {
    const design = await readDesign(file.text, name);
    if (design) await open(design);
  }
  if (isWanted()) setOpening(null);
}

type Loaded = { readonly text: string } | { readonly error: LoadError };

async function load(url: string | null): Promise<Loaded> {
  if (!url) return { error: 'notInGallery' };
  try {
    const response = await fetch(url);
    if (response.ok) return { text: await response.text() };
    return { error: response.status === 404 ? 'notInGallery' : 'notLoaded' };
  } catch {
    return { error: 'notLoaded' };
  }
}
