import type { LaunchOptions, Locator } from '@playwright/test';
import type { EditorPage, Place } from './editorPage.ts';
import { type Picture, readPicture, shareOf } from './pictures.ts';
import { colorsOf } from './strips.ts';
import { test as base, expect } from './test.ts';

/** For all tests of 3D. */
export const test = base.extend<object, { launchOptions: LaunchOptions }>({
  // Without a window, Chromium draws on the processor, although there is a graphics card, and that takes many times as long. Not for
  // other tests: with the graphics card, it sometimes can't take pictures of a single px.
  launchOptions: [
    async ({ browserName }, use) => use(browserName === 'chromium' ? { args: ['--enable-gpu'] } : {}),
    { scope: 'worker' },
  ],
});

/** The strips in 3D. */
export const paperOn = ({ canvas }: EditorPage): Locator => canvas.locator('canvas');

/** Without a graphics card, and with other tests beside it, the first picture can take some seconds. */
export const waitForPaper = (editor: EditorPage) => expect(paperOn(editor)).toBeVisible({ timeout: 15_000 });

/** Opens a design of the gallery in 3D. */
export async function openPaper(editor: EditorPage, name: string): Promise<void> {
  await editor.page.goto(`app.html?template=${encodeURIComponent(name)}&strips=3d`);
  await waitForPaper(editor);
  await colorsOf(editor).waitFor();
  await editor.page.getByRole('status').waitFor({ state: 'detached' });
}

const shot = (editor: EditorPage): Promise<Buffer> =>
  // Without the bars and texts that lie on it.
  paperOn(editor).screenshot({
    style: '[data-canvas] ~ *:not(:has(canvas)) { visibility: hidden !important; }',
  });

/** What 3D shows, once it stands still. */
export async function paperPicture(editor: EditorPage): Promise<Picture> {
  let last = await shot(editor);
  await expect(async () => {
    const next = await shot(editor);
    const isSame = next.equals(last);
    last = next;
    expect(isSame).toBe(true);
  }).toPass({ intervals: [50], timeout: 15_000 });
  return readPicture(last);
}

/**
 * The share of px that aren't the same in two pictures of 3D. Paper without a color is almost as bright as the table, so this has
 * to see small differences. Both come from the same browser, so there are none by chance.
 */
export const changeIn = (one: Picture, other: Picture): number =>
  shareOf(one, (color, { x, y }) => {
    const there = other.at(x, y);
    return color.some((part, i) => Math.abs(part - (there[i] ?? 0)) > 8);
  });

export interface Spot extends Place {
  /** Its share of all px. */
  readonly share: number;
}
/**
 * Where a color is in a picture, and how much of it. Light and shade make paper brighter and darker, so this goes by the hue, in
 * degrees.
 */
export function spotIn({ width, height, at }: Picture, hue: number): Spot {
  let [count, left, top] = [0, 0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [red, green, blue] = at(x, y);
      const [most, least] = [Math.max(red, green, blue), Math.min(red, green, blue)];
      const range = most - least;
      if (range < 60) continue;
      const sixth =
        most === red
          ? (green - blue) / range
          : most === green
            ? 2 + (blue - red) / range
            : 4 + (red - green) / range;
      const away = Math.abs(((sixth * 60 + 360) % 360) - hue);
      if (Math.min(away, 360 - away) > 12) continue;
      [count, left, top] = [count + 1, left + x, top + y];
    }
  }
  return { x: left / count, y: top / count, share: count / (width * height) };
}

/** In the middle of the canvas, where nothing lies on it. */
export async function middleOf(editor: EditorPage): Promise<Place> {
  return (await editor.canvasBox()).middle;
}
