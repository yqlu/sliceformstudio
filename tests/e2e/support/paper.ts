import type { LaunchOptions, Locator, Page } from '@playwright/test';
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
  page: async ({ page }, use) => {
    await watchPaper(page);
    await use(page);
  },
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

/**
 * The light on the paper comes from a worker, the picture of the table from the site, and the graphics card works out the shade before
 * anything of it can be seen. So 3D can stand still and not be done. This listens to what the page orders and draws.
 */
export async function watchPaper(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const missing = { light: 0, aloft: false, pictures: 0 };
    let lifted = '';
    const Own = window.Worker;
    window.Worker = class extends Own {
      constructor(...all: ConstructorParameters<typeof Worker>) {
        super(...all);
        this.addEventListener('message', ({ data }) => {
          if (data.kind === 'light' && data.id >= missing.light) missing.light = 0;
          if (data.kind === 'aloft' && data.key === lifted) missing.aloft = false;
        });
      }
      override postMessage(order: {
        kind?: string;
        id?: number;
        lifted?: { key: string };
        isThere?: boolean;
      }) {
        if (order.kind === 'lift') {
          lifted = order.lifted?.key ?? '';
          missing.aloft = lifted !== '' && !order.isThere;
        } else if (order.kind === 'build' || order.kind === 'light') {
          missing.light = order.id ?? 0;
          if (order.kind === 'build') lifted = '';
          missing.aloft = lifted !== '';
        }
        super.postMessage(order);
      }
    };
    const load = window.fetch;
    window.fetch = async (...all) => {
      const answer = load(...all);
      if (!String(all[0]).includes('.avif')) return answer;
      missing.pictures++;
      // If it is there, it still has to be unpacked.
      const isDone = () => missing.pictures--;
      answer.then((there) => (there.ok ? undefined : isDone()), isDone);
      return answer;
    };
    const unpack = window.createImageBitmap;
    Object.assign(window, {
      createImageBitmap: async (...all: Parameters<typeof createImageBitmap>) => {
        const px = await unpack(...all);
        missing.pictures--;
        return px;
      },
    });
    let drawn = 0;
    for (const name of ['drawElements', 'drawArrays'] as const) {
      const own = WebGL2RenderingContext.prototype[name];
      Object.defineProperty(WebGL2RenderingContext.prototype, name, {
        value(this: WebGL2RenderingContext, ...all: unknown[]) {
          drawn++;
          Reflect.apply(own, this, all);
        },
      });
    }
    const isLit = () => missing.light === 0 && !missing.aloft && missing.pictures === 0;
    Object.assign(window, { paperNow: () => ({ isLit: isLit(), drawn }) });
  });
}
interface PaperNow {
  readonly isLit: boolean;
  /** How often something was drawn since the page was opened. */
  readonly drawn: number;
}
export const paperNow = ({ page }: EditorPage): Promise<PaperNow> =>
  page.evaluate(() => {
    const ask: unknown = Reflect.get(window, 'paperNow');
    if (typeof ask !== 'function') throw new Error('Take `test` from here');
    return ask();
  });

/**
 * To be called before the page is opened. Returns a function that says whether light on the paper, also on lifted strips, gets from the
 * worker to the page. What was held back arrives once it does.
 */
export async function gateForLight(page: Page): Promise<(isOpen: boolean) => Promise<void>> {
  await page.addInitScript(() => {
    let isOpen = true;
    let held: (() => void)[] = [];
    const Own = window.Worker;
    window.Worker = class extends Own {
      override set onmessage(hear: (event: MessageEvent) => void) {
        super.onmessage = (event: MessageEvent) => {
          if (['light', 'aloft'].includes(event.data.kind) && !isOpen) held.push(() => hear(event));
          else hear(event);
        };
      }
    };
    Object.assign(window, {
      setGateForLight: (next: boolean) => {
        isOpen = next;
        if (!isOpen) return;
        for (const arrive of held) arrive();
        held = [];
      },
    });
  });
  return (isOpen) =>
    page.evaluate((next) => {
      const set: unknown = Reflect.get(window, 'setGateForLight');
      if (typeof set === 'function') set(next);
    }, isOpen);
}

const shot = (editor: EditorPage): Promise<Buffer> =>
  // Without the bars and texts that lie on it.
  paperOn(editor).screenshot({
    style: '[data-canvas] ~ *:not(:has(canvas)) { visibility: hidden !important; }',
  });

/** What 3D shows, once it stands still. */
export async function paperPicture(editor: EditorPage): Promise<Picture> {
  let [before, last] = [await paperNow(editor), await shot(editor)];
  await expect(async () => {
    const [now, next] = [await paperNow(editor), await shot(editor)];
    const isDone = before.isLit && now.isLit && before.drawn === now.drawn && next.equals(last);
    [before, last] = [now, next];
    expect(isDone).toBe(true);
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
