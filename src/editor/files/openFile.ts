import { editorStore } from '../store/editorStore.ts';
import { fileMessage } from '../text/messages.ts';
import { readDesign } from './readDesign.ts';
import { replaceDesign } from './replaceDesign.ts';

/** Some of the oldest files end in .wlpr, and phones like to add an ending of their own, such as .json. */
const ENDING = /\.(slfm|wlpr)(\.\w+)?$/i;

/** Bytes. The largest designs take less than a tenth of this. Reading a film would only take long. */
const MAX_SIZE = 50e6;

/** Opens a file that someone chose or dropped, or says why it can't. */
export async function openFile(file: File): Promise<void> {
  const { say } = editorStore.getState();
  if (file.size > MAX_SIZE) return say(fileMessage('tooLarge', file.name), 'error');
  // A folder is a file too when it is dropped, until someone tries to read it.
  const text = await file.text().catch(() => null);
  if (text === null) return say(fileMessage('unreadable', file.name), 'error');
  const design = await readDesign(text, file.name);
  if (!design) return;
  await replaceDesign(() => editorStore.getState().open(design, file.name.replace(ENDING, '')));
}

/** Lets someone pick a file and opens it. */
export function chooseFile(): void {
  const input = document.createElement('input');
  input.type = 'file';
  // Phones don't know these endings, and some would offer no file at all.
  if (!matchMedia('(pointer: coarse)').matches) input.accept = '.slfm,.wlpr';
  input.addEventListener('change', () => {
    const [file] = input.files ?? [];
    if (file) void openFile(file);
  });
  input.click();
}
