import { useSyncExternalStore } from 'react';

const isCanvas = (element: unknown): boolean =>
  element instanceof HTMLElement && element.dataset.canvas !== undefined;

/** Whether a key press is for the canvas. So it is when nothing has the keyboard, as before the first click. */
export const isKeyboardOnCanvas = ({ target }: Event): boolean =>
  target === document.body || isCanvas(target);

function onFocusChange(listen: () => void): () => void {
  document.addEventListener('focusin', listen);
  document.addEventListener('focusout', listen);
  return () => {
    document.removeEventListener('focusin', listen);
    document.removeEventListener('focusout', listen);
  };
}

/** Whether the keyboard is on the canvas, also after a click on it, when browsers don't show that. */
export const useKeyboardOnCanvas = (): boolean =>
  useSyncExternalStore(onFocusChange, () => isCanvas(document.activeElement));
