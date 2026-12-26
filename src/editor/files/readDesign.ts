import type { Result } from '../../core/brand.ts';
import type { OpenError } from '../../core/file/openDesign.ts';
import type { Design } from '../../core/model/design.ts';
import { addPart } from '../loading/loadAhead.ts';
import { editorStore, newId } from '../store/editorStore.ts';
import { loadMessage, openMessage } from '../text/messages.ts';

/** Reading files takes a lot of code that nobody needs before. null if it doesn't arrive. */
export const loadReader = () => import('../../core/file/openCurrent.ts').catch(() => null);

/** For old files. It is loaded ahead, so that one from the disk also opens without a connection. */
const loadOldReader = () => import('../../core/file/openDesign.ts').catch(() => null);
addPart(loadOldReader);

/** What is in the text of a .slfm file. null if the code that reads it doesn't arrive. */
export async function openText(text: string): Promise<Result<Design, OpenError> | null> {
  const reader = await loadReader();
  if (!reader) return null;
  return reader.openCurrent(text, newId) ?? (await loadOldReader())?.openDesign(text, newId) ?? null;
}

/** The design in the text of a .slfm file. If there is none, it says why. */
export async function readDesign(text: string, name: string): Promise<Design | null> {
  const opened = await openText(text);
  if (opened?.ok) return opened.value;
  const { say } = editorStore.getState();
  say(opened ? openMessage(opened.error, name) : loadMessage('notLoaded', name), 'error');
  return null;
}
