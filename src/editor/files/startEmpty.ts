import { EMPTY_DESIGN } from '../../core/model/design.ts';
import { UNTITLED } from '../store/createEditorStore.ts';
import { editorStore } from '../store/editorStore.ts';
import { replaceDesign } from './replaceDesign.ts';

export const startEmpty = (): Promise<void> =>
  replaceDesign(() => editorStore.getState().open(EMPTY_DESIGN, UNTITLED));
