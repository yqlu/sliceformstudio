import { editorStore } from '../store/editorStore.ts';

/** Downloads the design as a file. */
export async function saveFile(): Promise<void> {
  // What is saved is what is on the screen.
  editorStore.getState().draft?.apply();
  const { saveDesign } = await import('../../core/file/saveDesign.ts');
  const { design, fileName, markSaved } = editorStore.getState();
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([saveDesign(design)], { type: 'application/json' }));
  link.download = `${fileName}.slfm`;
  link.click();
  URL.revokeObjectURL(link.href);
  markSaved(fileName);
}
