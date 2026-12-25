declare global {
  interface Window {
    /** Only Chrome, Edge and their relatives have it, and TypeScript doesn't know it. */
    readonly showSaveFilePicker?: SavePicker;
  }
}

type SavePicker = (options: {
  readonly suggestedName: string;
  /** The browser starts in the folder that was used last with this id. */
  readonly id: string;
  readonly types: readonly { readonly description: string; readonly accept: Record<string, string[]> }[];
}) => Promise<FileSystemFileHandle>;

/** Lets someone choose where to save, in the window of the system. */
export async function pickFile(
  suggestedName: string,
): Promise<FileSystemFileHandle | 'cancelled' | 'unavailable'> {
  if (!window.showSaveFilePicker) return 'unavailable';
  try {
    return await window.showSaveFilePicker({
      suggestedName,
      id: 'designs',
      types: [{ description: 'Sliceform Studio design', accept: { 'application/octet-stream': ['.slfm'] } }],
    });
  } catch (error) {
    // Everything else is a browser that has the window but doesn't show it, for example inside of another page.
    return error instanceof DOMException && error.name === 'AbortError' ? 'cancelled' : 'unavailable';
  }
}

/** False if that didn't work. The file is then as it was before. */
export async function writeTo(file: FileSystemFileHandle, text: string): Promise<boolean> {
  try {
    const stream = await file.createWritable();
    await stream.write(text);
    await stream.close();
    return true;
  } catch {
    return false;
  }
}
