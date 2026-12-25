import { editorStore, newId } from '../store/editorStore.ts';
import { loadMessage, openMessage } from '../text/messages.ts';

/** Reading files takes a lot of code that nobody needs before. null if it doesn't arrive. */
export const loadReader = () => import('../../core/file/openDesign.ts').catch(() => null);

/** Opens the text of a .slfm file, or says why it can't. */
export async function openText(text: string, name: string): Promise<void> {
  const reader = await loadReader();
  const { open, say } = editorStore.getState();
  if (!reader) {
    say(loadMessage('notLoaded', name), 'error');
    return;
  }
  const opened = reader.openDesign(text, newId);
  if (opened.ok) open(opened.value, name);
  else say(openMessage(opened.error, name), 'error');
}
