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

/** Opens a design of the gallery in strip view. */
export async function openStrips(editor: EditorPage, name: string): Promise<void> {
  await editor.page.goto(`app.html?template=${encodeURIComponent(name)}&strips=true`);
  await editor.canvas.locator('path[data-strip]').first().waitFor({ state: 'attached' });
  await editor.page.getByRole('status').waitFor({ state: 'detached' });
}

/** From the one at the bottom to the one on top. */
export const stripsOf = ({ canvas }: EditorPage): Promise<readonly StripOnScreen[]> =>
  canvas.locator('path[data-strip]').evaluateAll((paths) =>
    paths.map((path) => {
      if (!(path instanceof SVGPathElement)) throw new Error('Not a path');
      const toWindow = path.getScreenCTM() ?? new DOMMatrix();
      const pieces = (path.getAttribute('d') ?? '').split('Z').filter(Boolean);
      const corners = pieces.map((piece) =>
        [...piece.matchAll(/[ML](\S+?) ([^ML]+)/g)].map(([, x, y]) => new DOMPoint(Number(x), Number(y))),
      );
      // The mouse is only ever at whole px, and strips are a few px wide.
      const isWellInside = ({ x, y }: DOMPoint) =>
        [-1, 0, 1].every((by) =>
          [new DOMPoint(x + by, y), new DOMPoint(x, y + by)].every((place) => path.isPointInFill(place)),
        );
      // Halfway between two corners that are across from each other, in the first piece where that is inside.
      const inside = corners
        .flatMap((piece) =>
          piece.flatMap((a, i) =>
            piece.slice(i + 1).map((b) => new DOMPoint((a.x + b.x) / 2, (a.y + b.y) / 2)),
          ),
        )
        .find(isWellInside);
      const { x, y } = (inside ?? new DOMPoint()).matrixTransform(toWindow);
      return { key: path.dataset.strip ?? '', color: getComputedStyle(path).fill, on: { x, y } };
    }),
  );
