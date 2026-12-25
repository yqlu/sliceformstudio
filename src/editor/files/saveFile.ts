import type { Design } from '../../core/model/design.ts';
import { UNTITLED } from '../store/createEditorStore.ts';
import { editorStore } from '../store/editorStore.ts';
import { savedMessage } from '../text/messages.ts';
import { claimOnly } from './claims.ts';
import { fileNameFrom } from './fileName.ts';
import { keeper } from './keepWork.ts';
import { pickFile, writeTo } from './pickFile.ts';

const ENDING = '.slfm';

/** Where Save puts the design again, for as long as that and its name stay the same. */
interface Target {
  readonly file: FileSystemFileHandle;
  /** As in the store. */
  readonly opened: number;
  readonly fileName: string;
}
let target: Target | null = null;

/** Saves under the name in the top bar: in the file that was picked with Save as, or else as a download. */
export async function saveFile(): Promise<void> {
  const written = await write();
  if (!written) return;
  const { opened, fileName } = editorStore.getState();
  const isTarget = target?.opened === opened && target.fileName === fileName;
  // A file can be moved, or the browser asks again and someone says no.
  const isDone = isTarget && target !== null && (await writeTo(target.file, written.text));
  if (!isDone) {
    target = null;
    download(nameNow() + ENDING, written.text);
  }
  finish(nameNow(), written);
}

/** Asks for a place and a name, with the window of the system if the browser has one for that. */
export async function saveFileAs(): Promise<void> {
  const written = await write();
  if (!written) return;
  const picked = await pickFile(nameNow() + ENDING);
  if (picked === 'cancelled') return;
  if (picked === 'unavailable' || !(await writeTo(picked, written.text))) {
    editorStore.getState().showDialog({ kind: 'saveAs' });
    return;
  }
  const name = picked.name.replace(/\.slfm$/i, '') || UNTITLED;
  goOnAs(name);
  target = { file: picked, opened: editorStore.getState().opened, fileName: name };
  finish(name, written);
}

/** The same without such a window. */
export async function downloadAs(name: string): Promise<void> {
  const written = await write();
  if (!written) return;
  goOnAs(name);
  download(name + ENDING, written.text);
  finish(name, written);
}

/** What is needed to save. null if it doesn't arrive. */
export const loadWriter = () => import('./writeDesign.ts').catch(() => null);

const nameNow = (): string => fileNameFrom(editorStore.getState().fileName) || UNTITLED;

/** Under another name, this is another design. The copy of the one before stays in the browser as it is now. */
function goOnAs(name: string): void {
  const { fileName, keptAs, rename, setKeptAs } = editorStore.getState();
  if (name === fileName) return;
  if (keptAs !== null) {
    keeper.keepNow();
    setKeptAs(null);
    claimOnly(null);
  }
  rename(name);
}

interface Written {
  readonly design: Design;
  readonly text: string;
  /** Without the changes in a panel, because they can't be applied. */
  readonly isWithoutDraft: boolean;
}

/**
 * The design as the text of a file that is known to be good. Changes in a panel are applied first, so that the file has what
 * is on the screen. If they can't be, it goes without them. null after saying what is wrong.
 */
async function write(): Promise<Written | null> {
  const writer = await loadWriter();
  const isWithoutDraft = editorStore.getState().draft?.apply() === false;
  const { design, view, fileName, say } = editorStore.getState();
  if (!writer) {
    say(savedMessage('notLoaded', fileName), 'error');
    return null;
  }
  const { text, isSound } = writer.writeDesign(design, view);
  if (!isSound) {
    const file = `${nameNow()} (broken)${ENDING}`;
    download(file, text);
    say(savedMessage('broken', file), 'error');
    return null;
  }
  return { design, text, isWithoutDraft };
}

function finish(name: string, { design, isWithoutDraft }: Written): void {
  const { markSaved, say } = editorStore.getState();
  markSaved(design);
  say(savedMessage(isWithoutDraft ? 'withoutDraft' : 'saved', name + ENDING));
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
