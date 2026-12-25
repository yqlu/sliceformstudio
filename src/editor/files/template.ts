import { editorStore } from '../store/editorStore.ts';
import { type LoadError, loadMessage } from '../text/messages.ts';
import { loadReader, openText } from './openText.ts';

/** The design that the address asks for, as in app.html?template=girih_ii. */
export const templateIn = (search: string): string | null =>
  new URLSearchParams(search).get('template') || null;

/** null for names that no file in the gallery can have, so that the address never leads anywhere else. */
export function galleryUrl(name: string): string | null {
  // Some servers take an encoded slash for a slash.
  const isFileName = /^[^/\\\p{Cc}]+$/u.test(name) && !name.startsWith('.');
  return isFileName ? `slfm_files/gallery/${encodeURIComponent(name)}.slfm` : null;
}

/** Loads a design from the gallery and opens it, unless another one was opened in the meantime. */
export async function openTemplate(name: string): Promise<void> {
  const { setOpening, say } = editorStore.getState();
  setOpening(name);
  // At the same time as the code that reads it.
  const [file] = await Promise.all([loadGalleryFile(name), loadReader()]);
  if (editorStore.getState().opening !== name) return;
  if ('text' in file) await openText(file.text, name);
  else say(loadMessage(file.error, name), 'error');
  setOpening(null);
}

type GalleryFile = { readonly text: string } | { readonly error: LoadError };

async function loadGalleryFile(name: string): Promise<GalleryFile> {
  const url = galleryUrl(name);
  if (!url) return { error: 'notInGallery' };
  try {
    const response = await fetch(url);
    if (response.ok) return { text: await response.text() };
    return { error: response.status === 404 ? 'notInGallery' : 'notLoaded' };
  } catch {
    return { error: 'notLoaded' };
  }
}
