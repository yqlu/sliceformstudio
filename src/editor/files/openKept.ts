import { editorStore } from '../store/editorStore.ts';
import { copyMessage, fileMessage } from '../text/messages.ts';
import { claim, claimOnly } from './claims.ts';
import { type KeptDesign, keptDesign } from './keptDesigns.ts';
import { readDesign } from './readDesign.ts';
import { replaceDesign } from './replaceDesign.ts';

/**
 * Goes on with a design from the storage of this browser. If another tab works on it, this tab gets a copy, which is
 * stored by itself with its first change.
 */
export async function openKept({ id, name }: Pick<KeptDesign, 'id' | 'name'>): Promise<void> {
  await replaceDesign(async () => {
    // Before anything else, so that it isn't removed to make room for the design that was open until now.
    const claimed = await claim(id);
    const { open, say } = editorStore.getState();
    // Another tab may have changed or removed it since someone saw it in a list.
    const kept = keptDesign(id);
    if (!kept) return say(fileMessage('removed', name), 'error');
    const design = await readDesign(kept.text, kept.name);
    if (!design) return;
    const { isSaved, template } = kept;
    open(design, kept.name, { keptAs: claimed === 'mine' ? id : null, isSaved, template });
    if (claimed === 'taken') say(copyMessage(kept.name));
  });
  // In case it didn't open.
  claimOnly(editorStore.getState().keptAs);
}
