import { PREVIEW_SIZE } from '../../../src/site/previews.ts';
import type { EditorPage } from '../../../tests/e2e/support/editorPage.ts';
import type { Scene } from '../scene.ts';
import { aboutToDetach } from './docs.ts';

/** px. White, between two drawings. */
const LINE = 6;

/** What chats show next to a link. They make them as small as 300 px, so there is little in each, and that is large. */
export const SCENES: readonly Scene[] = [
  {
    name: 'previews/app',
    isPreview: true,
    window: PREVIEW_SIZE,
    // The strips go on where the tiles end, in the middle of a star.
    before: (editor) =>
      showDrawings(editor, 385, [
        { file: 'gallery/lucky_7-tiles.svg', from: -192.5 },
        { file: 'gallery/lucky_7-strips.svg', from: 0 },
      ]),
  },
  {
    name: 'previews/docs',
    isPreview: true,
    open: { tiling: 'Girih tiles' },
    window: { width: 780, height: 520 },
    before: aboutToDetach,
    // The upper half, without the bar at the bottom.
    part: async (editor) => {
      const { left, right, top, middle } = await editor.bounds();
      const width = 1.12 * (right - left);
      const height = (width * PREVIEW_SIZE.height) / PREVIEW_SIZE.width;
      return { x: middle.x - width / 2, y: top - 8, width, height };
    },
  },
  {
    name: 'previews/tutorial',
    isPreview: true,
    window: PREVIEW_SIZE,
    // The same tile three times.
    before: (editor) =>
      showDrawings(
        editor,
        560,
        ['tiling', 'motifs', 'strips'].map((step) => ({
          file: `home/cathedral-${step}.svg`,
          from: -560 / 6,
        })),
      ),
  },
];

interface Column {
  /** In /slfm_files. */
  readonly file: string;
  /** Where its left side is, from the middle of the first drawing. */
  readonly from: number;
}

/**
 * Drawings from the pages beside each other, instead of the editor. All drawings of a design have its coordinates, so they fit
 * together. `wide` is how much of the design is as wide as the picture.
 */
async function showDrawings({ page }: EditorPage, wide: number, columns: readonly Column[]): Promise<void> {
  const drawings = await Promise.all(
    columns.map(async ({ file, from }) => {
      const src = new URL(`/slfm_files/${file}`, page.url()).href;
      const box = /viewBox="([^"]+)"/.exec(await (await page.request.get(src)).text())?.[1];
      if (!box) throw new Error(`${file} is no drawing`);
      const [left = 0, top = 0, width = 0, height = 0] = box.split(' ').map(Number);
      return { src, from, left, top, width, height };
    }),
  );
  const [first] = drawings;
  if (!first) return;
  const [x, y] = [first.left + first.width / 2, first.top + first.height / 2];
  const high = (wide * PREVIEW_SIZE.height) / PREVIEW_SIZE.width;
  const each = wide / columns.length;
  const parts = drawings.map(
    ({ src, from, left, top, width, height }) =>
      `<svg viewBox="${x + from} ${y - high / 2} ${each} ${high}" preserveAspectRatio="xMidYMid slice">
        <image href="${src}" x="${left}" y="${top}" width="${width}" height="${height}" />
      </svg>`,
  );
  await page.setContent(`<style>
      body { display: flex; gap: ${LINE}px; height: 100vh; margin: 0; background: white }
      svg { flex: 1; min-width: 0; height: 100% }
    </style>${parts.join('')}`);
}
