import { UNTITLED } from '../store/createEditorStore.ts';
import { editorStore } from '../store/editorStore.ts';
import { savedMessage } from '../text/messages.ts';
import { fileNameFrom } from './fileName.ts';

/**
 * Downloads the design as a file, and makes sure that the file is good before it counts as saved. Changes in a panel are
 * applied first, so that the file has what is on the screen. If they can't be, it is saved without them.
 */
export async function saveFile(): Promise<void> {
  const writer = await import('./writeDesign.ts').catch(() => null);
  editorStore.getState().draft?.apply();
  const { design, draft, fileName, markSaved, say } = editorStore.getState();
  if (!writer) return say(savedMessage('notLoaded', fileName), 'error');
  const name = fileNameFrom(fileName) || UNTITLED;
  const { text, isSound } = writer.writeDesign(design);
  const file = isSound ? `${name}.slfm` : `${name} (broken).slfm`;
  download(file, text);
  if (!isSound) return say(savedMessage('broken', file), 'error');
  markSaved();
  say(savedMessage(draft?.unsaved ? 'withoutDraft' : 'saved', file));
}

function download(name: string, text: string): void {
  const link = document.createElement('a');
  // A type that some browser knows better would get an ending of its own.
  link.href = URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' }));
  link.download = name;
  link.click();
  // Some browsers only start to read it later.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
