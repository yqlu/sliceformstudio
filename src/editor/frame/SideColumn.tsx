import { whenNeeded } from '../loading/whenNeeded.tsx';
import { Palette } from '../palette/Palette.tsx';
import { editorStore, useEditor } from '../store/editorStore.ts';

const StripsColumn = whenNeeded(
  async () => (await import('../strips/StripsColumn.tsx')).StripsColumn,
  () => editorStore.getState().setMode('tiles'),
);

/** What there is to work with: tiles, or colors for strips. */
export const SideColumn = () =>
  useEditor(({ mode }) => mode.kind) === 'strips' ? <StripsColumn /> : <Palette />;
