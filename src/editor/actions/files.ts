import { saveFile } from '../files/saveFile.ts';
import { editorStore } from '../store/editorStore.ts';
import type { Action } from './action.ts';

export const newDesign: Action = {
  label: 'New',
  keys: [],
  run: () => editorStore.getState().showDialog({ kind: 'newDesign' }),
};

export const openFile: Action = {
  label: 'Open',
  keys: ['mod+o'],
  alsoWhileTyping: true,
  run: () => editorStore.getState().showDialog({ kind: 'openDesign' }),
};

export const save: Action = {
  label: 'Save',
  keys: ['mod+s', 's'],
  alsoWhileTyping: true,
  onlyOnce: true,
  run: () => void saveFile(),
};
