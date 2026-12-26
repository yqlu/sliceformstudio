import { switchTo } from '../../../tests/e2e/support/strips.ts';
import type { Scene } from '../scene.ts';

export const SCENES: readonly Scene[] = [
  { name: 'home/tilings' },
  {
    name: 'home/motif',
    open: { tiling: 'Octagons and squares' },
    before: (editor) => editor.pencil(0).click(),
  },
  {
    name: 'home/strips',
    open: { gallery: 'festival_colored' },
    before: (editor) => switchTo(editor.page, 'Strips'),
  },
];
