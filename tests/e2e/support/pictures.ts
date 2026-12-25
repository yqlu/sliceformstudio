import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import sharp from 'sharp';
import type { Place } from './editorPage.ts';

type Rgb = readonly [number, number, number];

/** The px of a picture file. */
export interface Picture {
  readonly width: number;
  readonly height: number;
  readonly at: (x: number, y: number) => Rgb;
}

export async function readPicture(bytes: Buffer): Promise<Picture> {
  const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const partAt = (i: number) => data[i] ?? 0;
  return {
    width,
    height,
    at: (x, y) => {
      const i = (y * width + x) * channels;
      // Nothing may shine through.
      if (partAt(i + 3) !== 255) throw new Error(`Not opaque at ${x}, ${y}`);
      return [partAt(i), partAt(i + 1), partAt(i + 2)];
    },
  };
}

/** The file that something makes the browser download, as it is. */
export async function pictureBy(
  page: Page,
  action: () => Promise<void>,
): Promise<{ readonly name: string; readonly bytes: Buffer }> {
  const [download] = await Promise.all([page.waitForEvent('download'), action()]);
  return { name: download.suggestedFilename(), bytes: await readFile(await download.path()) };
}

const WHITE: Rgb = [255, 255, 255];
const isSame = (a: Rgb, b: Rgb): boolean => a.every((part, i) => part === b[i]);

/** The share of all px that something is true for. */
export function shareOf({ width, height, at }: Picture, isIt: (color: Rgb, at: Place) => boolean): number {
  let count = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) if (isIt(at(x, y), { x, y })) count++;
  }
  return count / (width * height);
}
export const shareWith = (picture: Picture, color: Rgb): number =>
  shareOf(picture, (other) => isSame(color, other));

/** The share of px that look different in two pictures of the same size. Each program smooths edges in its own way. */
export function difference(one: Picture, other: Picture): number {
  if (one.width !== other.width || one.height !== other.height) {
    throw new Error(`${one.width} × ${one.height} px and ${other.width} × ${other.height} px`);
  }
  return shareOf(one, (color, { x, y }) => {
    const there = other.at(x, y);
    return color.some((part, i) => Math.abs(part - (there[i] ?? 0)) > 80);
  });
}

/** Around everything that isn't white. */
export function drawnPart(picture: Picture) {
  let [left, top, right, bottom] = [Infinity, Infinity, 0, 0];
  shareOf(picture, (color, { x, y }) => {
    if (isSame(color, WHITE)) return false;
    [left, top, right, bottom] = [
      Math.min(left, x),
      Math.min(top, y),
      Math.max(right, x + 1),
      Math.max(bottom, y + 1),
    ];
    return true;
  });
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

/** Whether a color is somewhere within `reach` px of a place. The browser says it like "rgb(244, 67, 54)". */
export function hasColorNear({ at }: Picture, { x, y }: Place, color: string, reach: number): boolean {
  const around = Array.from({ length: 2 * reach + 1 }, (_, i) => i - reach);
  return around.some((dx) =>
    around.some((dy) => `rgb(${at(Math.round(x) + dx, Math.round(y) + dy).join(', ')})` === color),
  );
}
