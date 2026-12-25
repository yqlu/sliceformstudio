import { openText } from './openText.ts';

const ENDING = /\.(slfm|wlpr)$/i;

/** Lets someone pick a file and opens it. Some of the oldest files end in .wlpr. */
export function chooseFile(): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.slfm,.wlpr';
  input.addEventListener('change', async () => {
    const [file] = input.files ?? [];
    if (file) await openText(await file.text(), file.name.replace(ENDING, ''));
  });
  input.click();
}
