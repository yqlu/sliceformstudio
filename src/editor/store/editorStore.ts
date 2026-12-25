import { useStore } from 'zustand/react';
import { createEditorStore } from './createEditorStore.ts';
import type { EditorState } from './editorState.ts';

let made = 0;
/** Ids are only compared within one visit: opening a file gives everything in it a new one. */
export const newId = (): string => (made++).toString(36);

/** The state of the one editor on the page. */
export const editorStore = createEditorStore(newId);

/** Select something small. A component renders again whenever the selected value is another one. */
export const useEditor = <T>(select: (state: EditorState) => T): T => useStore(editorStore, select);
