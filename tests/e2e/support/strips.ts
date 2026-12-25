import type { Locator, Page } from '@playwright/test';
import type { EditorPage, Place } from './editorPage.ts';

export interface StripOnScreen {
  /** Names it for as long as the tiles stay as they are. */
  readonly key: string;
  /** As the screen shows it, for example "rgb(244, 67, 54)". */
  readonly color: string;
  /** A place where this strip is on top. */
  readonly on: Place;
}

export const UNPAINTED = 'rgb(220, 220, 220)';
export const RED = 'rgb(244, 67, 54)';

export const switchTo = (page: Page, mode: 'Tiles' | 'Strips'): Promise<void> =>
  page
    .getByRole('group', { name: 'What the canvas shows' })
    .getByRole('button', { name: mode, exact: true })
    .click();

/** The list of colors beside the canvas. */
export const colorsOf = ({ page }: EditorPage): Locator => page.getByRole('region', { name: 'Colors' });

/** Chooses the color to paint with, as someone does who uses the keyboard. So the mouse stays where it is. */
export async function chooseBrush(editor: EditorPage, color: string): Promise<void> {
  const button = colorsOf(editor).getByRole('button', { name: new RegExp(`^${color}`) });
  await button.first().focus();
  await editor.page.keyboard.press('Enter');
}

/** Opens a design of the gallery in strip view. */
export async function openStrips(editor: EditorPage, name: string): Promise<void> {
  await editor.page.goto(`app.html?template=${encodeURIComponent(name)}&strips=true`);
  await editor.canvas.locator('path[data-strip]').first().waitFor({ state: 'attached' });
  // Once that is there, the canvas is smaller and everything moves.
  await colorsOf(editor).waitFor();
  await editor.page.getByRole('status').waitFor({ state: 'detached' });
}

/** The color that the screen shows for a strip right now. */
export const colorOf = ({ canvas }: EditorPage, key: string): Promise<string> =>
  canvas.locator(`path[data-strip="${key}"]`).evaluate((path) => getComputedStyle(path).fill);

/** Of the outline of a strip, where the screen has them. The browser's own box around a turned drawing is too large. */
export const cornersOf = ({ canvas }: EditorPage, key: string): Promise<readonly Place[]> =>
  canvas.locator(`path[data-strip="${key}"]`).evaluate((path) => {
    if (!(path instanceof SVGPathElement)) throw new Error('Not a path');
    const toWindow = path.getScreenCTM() ?? new DOMMatrix();
    return [...(path.getAttribute('d') ?? '').matchAll(/[ML](\S+?) ([^MLZ]+)/g)].map(([, left, top]) => {
      const { x, y } = new DOMPoint(Number(left), Number(top)).matrixTransform(toWindow);
      return { x, y };
    });
  });

/** The strip with the thick line around it, which is the one that the keyboard went to. null if there is none. */
export async function pickedOn({ canvas }: EditorPage): Promise<string | null> {
  const drawings = canvas.locator('use[href^="#strip-"]');
  if ((await drawings.count()) === 0) return null;
  return (await drawings.getAttribute('href'))?.replace('#strip-', '') ?? null;
}

/** The rings around places where two strips can't be put together. */
export const conflictsOn = ({ canvas }: EditorPage): Locator => canvas.locator('[data-conflict]');

/** From the one at the bottom to the one on top. */
export const stripsOf = ({ canvas }: EditorPage): Promise<readonly StripOnScreen[]> =>
  canvas.locator('path[data-strip]').evaluateAll((all) => {
    const paths = all.filter((path) => path instanceof SVGPathElement);
    /** Strips can lie on each other at their ends. Not right at the border either, where rounding decides. */
    const isOnTop = (path: SVGPathElement, { x, y }: DOMPoint): boolean => {
      const around = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => new DOMPoint(x + dx, y + dy)));
      const later = paths
        .slice(paths.indexOf(path) + 1)
        .filter((other) => other.parentNode === path.parentNode);
      return around.every(
        (place) => path.isPointInFill(place) && !later.some((other) => other.isPointInFill(place)),
      );
    };
    return paths.map((path) => {
      const toWindow = path.getScreenCTM() ?? new DOMMatrix();
      const pieces = (path.getAttribute('d') ?? '').split('Z').filter(Boolean);
      const corners = pieces.map((piece) =>
        [...piece.matchAll(/[ML](\S+?) ([^ML]+)/g)].map(([, x, y]) => new DOMPoint(Number(x), Number(y))),
      );
      // Halfway between two corners that are across from each other.
      const inside = corners
        .flatMap((piece) =>
          piece.flatMap((a, i) =>
            piece.slice(i + 1).map((b) => new DOMPoint((a.x + b.x) / 2, (a.y + b.y) / 2)),
          ),
        )
        .find((place) => isOnTop(path, place));
      const { x, y } = (inside ?? new DOMPoint()).matrixTransform(toWindow);
      return { key: path.dataset.strip ?? '', color: getComputedStyle(path).fill, on: { x, y } };
    });
  });
