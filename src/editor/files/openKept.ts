import { editorStore } from '../store/editorStore.ts';
import { copyMessage, fileMessage } from '../text/messages.ts';
import { claim } from './claims.ts';
import { type KeptDesign, keptDesigns } from './keptDesigns.ts';
import { readDesign } from './readDesign.ts';
import { replaceDesign } from './replaceDesign.ts';

/**
 * Goes on with a design from the storage of this browser. If another tab works on it, this tab gets a copy, which is
 * stored by itself with its first change.
 */
export const openKept = ({ id, name }: Pick<KeptDesign, 'id' | 'name'>): Promise<void> =>
  replaceDesign(async () => {
    const claimed = await claim(id);
    const { open, say } = editorStore.getState();
    // Another tab may have changed or removed it since someone saw it in a list.
    const kept = keptDesigns().find((design) => design.id === id);
    if (!kept) return say(fileMessage('removed', name), 'error');
    const design = await readDesign(kept.text, kept.name);
    if (!design) return;
    open(design, kept.name, { keptAs: claimed === 'mine' ? id : null, isSaved: kept.isSaved });
    if (claimed === 'taken') say(copyMessage(kept.name));
  });
