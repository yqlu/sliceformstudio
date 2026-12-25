/** Whether a key press is for the canvas. So it is when nothing has the keyboard, as before the first click. */
export const isKeyboardOnCanvas = ({ target }: Event): boolean =>
  target === document.body || (target instanceof HTMLElement && target.dataset.canvas !== undefined);
