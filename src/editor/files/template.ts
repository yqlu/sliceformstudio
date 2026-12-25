import { editorStore } from '../store/editorStore.ts';
import { changedMessage } from '../text/messages.ts';
import { keptDesigns } from './keptDesigns.ts';
import { openFromSite } from './openFromSite.ts';
import { openKept } from './openKept.ts';

/** The design that the address asks for, as in app.html?template=girih_ii. */
export const templateIn = (search: string): string | null =>
  new URLSearchParams(search).get('template') || null;

/** null for names that no file in the gallery can have, so that the address never leads anywhere else. */
export function galleryUrl(name: string): string | null {
  // Some servers take an encoded slash for a slash.
  const isFileName = /^[^/\\\p{Cc}]+$/u.test(name) && !name.startsWith('.');
  return isFileName ? `slfm_files/gallery/${encodeURIComponent(name)}.slfm` : null;
}

export const openTemplate = (name: string): Promise<void> =>
  openFromSite(name, galleryUrl(name), (design) => {
    editorStore.getState().open(design, name);
    offerChanged(name);
  });

/** Someone who comes back to a link or reloads the page may want the design as they left it. */
function offerChanged(name: string): void {
  const kept = keptDesigns().find((design) => design.name === name);
  if (!kept) return;
  editorStore.getState().say(changedMessage(kept), 'info', {
    label: 'Go on with yours',
    run: () => void openKept(kept),
  });
}
