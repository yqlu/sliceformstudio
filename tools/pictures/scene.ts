import type { Locator } from '@playwright/test';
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
 * A picture or a clip of the app. The editor is the one from the browser tests, so a scene can do and find everything that
 * a test can.
 */
export interface Scene {
  /** Its file in src/site/pictures without the ending, for example "docs/crop". */
  readonly name: string;
  /** What is open at the beginning: a design of the gallery, or a tiling by its name on the start page. */
  readonly open?: { readonly gallery: string } | { readonly tiling: string };
  /** px. 1280 × 800 if nothing is said. */
  readonly window?: { readonly width: number; readonly height: number };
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

export async function boxOf(part: Locator): Promise<Box> {
  const box = await part.boundingBox();
  if (!box) throw new Error(`Not on the screen: ${part}`);
  return box;
}
