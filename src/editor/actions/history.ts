import { announce } from '../frame/Announcements.tsx';
import { editorStore } from '../store/editorStore.ts';
import type { Action } from './action.ts';

export const undo: Action = {
  label: 'Undo',
  keys: ['mod+z'],
  isEnabled: ({ past, draft }) => past.length > 0 || Boolean(draft?.undo),
  run: () => {
    editorStore.getState().undo();
    announce('Undone');
  },
};

export const redo: Action = {
  label: 'Redo',
  keys: ['mod+shift+z', 'mod+y'],
  isEnabled: ({ future, draft }) => future.length > 0 || Boolean(draft?.redo),
  run: () => {
    editorStore.getState().redo();
    announce('Redone');
  },
};
