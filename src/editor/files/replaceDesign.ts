import { hasUnsavedChanges } from '../store/editorState.ts';
import { editorStore } from '../store/editorStore.ts';
import { keptMessage, notKeptMessage } from '../text/messages.ts';
import { keeper } from './keepWork.ts';

/**
 * Runs `open`, which puts another design in place of the current one. If changes to that would be lost, it only does so
 * once someone agrees.
 */
export async function replaceDesign(open: () => void | Promise<void>): Promise<void> {
  const before = editorStore.getState();
  const { fileName, say, showDialog } = before;
  const replace = async () => {
    await open();
    const isReplaced = editorStore.getState().opened !== before.opened;
    // Reloading the page would bring back the design that the address asked for at first.
    if (isReplaced && location.search) history.replaceState(null, '', location.pathname);
    return isReplaced;
  };
  const mayLeave = keeper.keepNow();
  const isKept = editorStore.getState().keptAs !== null;
  if (!mayLeave) {
    showDialog(null);
    say(notKeptMessage(fileName), 'error', { label: 'Discard changes', run: replace });
    return;
  }
  const isReplaced = await replace();
  const isSilent = editorStore.getState().notice === null;
  if (isReplaced && isKept && isSilent && hasUnsavedChanges(before)) say(keptMessage(fileName));
}
