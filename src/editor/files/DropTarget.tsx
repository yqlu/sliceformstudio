import { useEffect, useState } from 'react';
import { editorStore } from '../store/editorStore.ts';
import { DROP_MESSAGES } from '../text/messages.ts';
import { openFile } from './openFile.ts';

/** Opens a design that is dropped anywhere on the page. */
export function DropTarget() {
  const [isOver, setOver] = useState(false);
  useEffect(() => listenToDrops(setOver), []);
  return (
    isOver && (
      <div className="pointer-events-none fixed inset-2 z-40 flex items-center justify-center rounded-popup border-2 border-accent border-dashed bg-accent-soft/85">
        <p className="rounded-popup bg-popup px-5 py-3 font-semibold text-title shadow-popup">
          Drop a design to open it
        </p>
      </div>
    )
  );
}

const hasFiles = ({ dataTransfer }: DragEvent): boolean => dataTransfer?.types.includes('Files') ?? false;

function listenToDrops(onOver: (isOver: boolean) => void): () => void {
  const listening = new AbortController();
  const { signal } = listening;
  /** Whether what is being dragged comes from this page, such as a link in the bar. */
  let isOwn = false;
  const isMeant = (event: DragEvent) => {
    const isText = !hasFiles(event) && event.target instanceof Element && event.target.closest('input');
    return !isOwn && !isText;
  };
  window.addEventListener('dragstart', () => (isOwn = true), { signal });
  window.addEventListener('dragend', () => (isOwn = false), { signal });
  window.addEventListener(
    'dragover',
    (event) => {
      if (!isMeant(event)) return;
      // Otherwise the browser would leave the page and show the file.
      event.preventDefault();
      onOver(true);
    },
    { signal },
  );
  // Nothing is entered when the pointer leaves the window.
  window.addEventListener('dragleave', (event) => event.relatedTarget === null && onOver(false), { signal });
  window.addEventListener(
    'drop',
    (event) => {
      onOver(false);
      if (!isMeant(event)) return;
      event.preventDefault();
      const { say } = editorStore.getState();
      const [file, ...others] = event.dataTransfer?.files ?? [];
      if (!file) say(DROP_MESSAGES.noFile, 'error');
      else if (others.length > 0) say(DROP_MESSAGES.several, 'error');
      else void openFile(file);
    },
    { signal },
  );
  return () => listening.abort();
}
