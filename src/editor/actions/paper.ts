import { editorStore } from '../store/editorStore.ts';
import type { Action } from './action.ts';

export const putBack: Action = {
  label: 'Put lifted strips back',
  keys: ['escape'],
  modes: ['paper'],
  isEnabled: ({ paperPick }) => paperPick !== null,
  run: () => editorStore.getState().setPaperPick(null),
};
