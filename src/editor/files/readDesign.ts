import type { Design } from '../../core/model/design.ts';
import { editorStore, newId } from '../store/editorStore.ts';
import { loadMessage, openMessage } from '../text/messages.ts';

/** Reading files takes a lot of code that nobody needs before. null if it doesn't arrive. */
export const loadReader = () => import('../../core/file/openDesign.ts').catch(() => null);

/** The design in the text of a .slfm file. If there is none, it says why. */
export async function readDesign(text: string, name: string): Promise<Design | null> {
  const reader = await loadReader();
  const { say } = editorStore.getState();
  if (!reader) {
    say(loadMessage('notLoaded', name), 'error');
    return null;
  }
  const opened = reader.openDesign(text, newId);
  if (opened.ok) return opened.value;
  say(openMessage(opened.error, name), 'error');
  return null;
}
