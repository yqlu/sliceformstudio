import type { Locator, Page } from '@playwright/test';
import type { EditorPage } from '../../tests/e2e/support/editorPage.ts';
import type { Hand } from './hand.ts';

/** px in the window. */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * A picture or a clip of the app, in light and in dark mode, so it can't depend on colors that differ. The editor is the one from the browser tests, so a scene can do and find everything that
 * a test can.
 */
export interface Scene {
  /** Its file in src/site/pictures without the ending, for example "docs/crop". In dark mode, that is "docs/crop-dark". */
  readonly name: string;
  /** For links on other sites: only in light mode, and in static/previews, see src/site/previews.ts. */
  readonly isPreview?: true;
  /** What is open at the beginning: a design of the gallery, or a tiling by its name on the start page. */
  readonly open?: { readonly gallery: string } | { readonly tiling: string };
  /** px. 1280 × 800 if nothing is said. */
  readonly window?: { readonly width: number; readonly height: number };
  /**
   * For scenes in 3D. The graphics card draws these, so on another computer they are a bit different. On the processor, a clip would
   * take many minutes.
   */
  readonly is3D?: true;
  /** What happens before the picture is taken. */
  readonly before?: (editor: EditorPage) => Promise<unknown>;
  /** The part of the window to take, or all of it. */
  readonly part?: (editor: EditorPage) => Locator | Promise<Box>;
  /** What the clip shows, step by step. Without it, the scene is a picture. */
  readonly clip?: (hand: Hand, editor: EditorPage) => Promise<unknown>;
}

/** The box around some parts of the window, with room on all sides. */
export async function around(parts: readonly Locator[], room = 0): Promise<Box> {
  const boxes = await Promise.all(parts.map(boxOf));
  const [left, top] = [Math.min(...boxes.map(({ x }) => x)), Math.min(...boxes.map(({ y }) => y))];
  const right = Math.max(...boxes.map(({ x, width }) => x + width));
  const bottom = Math.max(...boxes.map(({ y, height }) => y + height));
  return { x: left - room, y: top - room, width: right - left + 2 * room, height: bottom - top + 2 * room };
}

/** The box around all tiles on the canvas, with room on all sides. */
export async function aroundTiles(editor: EditorPage, room = 0): Promise<Box> {
  const { left, right, top, bottom } = await editor.bounds();
  return { x: left - room, y: top - room, width: right - left + 2 * room, height: bottom - top + 2 * room };
}

/** The window without the bar at the top. */
export async function belowBar({ page }: EditorPage): Promise<Box> {
  const { width, height } = sizeOf(page);
  const bar = await boxOf(page.getByRole('banner'));
  return { x: 0, y: bar.height, width, height: height - bar.height };
}

/** The window without the column at the left. */
export async function besideColumn({ page, canvas }: EditorPage): Promise<Box> {
  const { width, height } = sizeOf(page);
  const { x } = await boxOf(canvas);
  return { x, y: 0, width: width - x, height };
}

/** The canvas and the panel beside it. */
export async function canvasAndPanel(editor: EditorPage): Promise<Box> {
  const { x, width } = await besideColumn(editor);
  return { ...(await belowBar(editor)), x, width };
}

function sizeOf(page: Page): { readonly width: number; readonly height: number } {
  const size = page.viewportSize();
  if (!size) throw new Error('Every scene has a size');
  return size;
}

export async function boxOf(part: Locator): Promise<Box> {
  const box = await part.boundingBox();
  if (!box) throw new Error(`Not on the screen: ${part}`);
  return box;
}
