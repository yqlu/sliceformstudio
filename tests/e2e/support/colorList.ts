import { expect, type Locator, type Page } from '@playwright/test';
import type { EditorPage, Place } from './editorPage.ts';
import { colorsOf, type StripOnScreen, stripsOf } from './strips.ts';
import { at } from './tileParts.ts';

/**
 * A color as the list shows it, for example ["Red", 3, 1] with strips 3 and 1. Without numbers while it is closed. 0 is the
 * room for a strip that is being dragged.
 */
export type ListedColor = readonly [name: string, ...strips: number[]];

const middleOf = async (part: Locator): Promise<Place> => {
  const box = await part.boundingBox();
  if (!box) throw new Error('It isn’t on the screen');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/** The list of colors beside the canvas, and the picker. */
export class ColorList {
  readonly editor: EditorPage;
  readonly page: Page;
  readonly region: Locator;
  readonly picker: Locator;
  /** What is typed in the picker. */
  readonly field: Locator;
  readonly otherColor: Locator;
  readonly takeOffAll: Locator;

  constructor(editor: EditorPage) {
    this.editor = editor;
    this.page = editor.page;
    this.region = colorsOf(editor);
    this.picker = this.page.getByRole('group', { name: /^(New color|Color to paint with)$/ });
    this.field = this.picker.getByRole('textbox', { name: 'Code or name' });
    this.otherColor = this.region.getByRole('button', { name: 'Other color' });
    this.takeOffAll = this.region.getByRole('button', { name: 'Remove all colors' });
  }

  /** `color` is its name in the list. */
  card(color: string): Locator {
    return this.region.locator('li[data-color]').filter({ has: this.brush(color) });
  }
  brush(color: string): Locator {
    return this.page.getByRole('button', { name: new RegExp(`^${color}, `) });
  }
  caret(color: string): Locator {
    return this.region.getByRole('button', { name: new RegExp(`strips?: ${color}$`) });
  }
  pencil(color: string): Locator {
    return this.region.getByRole('button', { name: `Change ${color}`, exact: true });
  }
  scissors(color: string): Locator {
    return this.region.getByRole('button', { name: `Cutting template: ${color}`, exact: true });
  }
  row(strip: number): Locator {
    return this.region.getByRole('button', { name: new RegExp(`^Strip ${strip} `) });
  }
  cross(strip: number): Locator {
    return this.region.getByRole('button', { name: `Take the color off strip ${strip}`, exact: true });
  }
  swatch(name: string): Locator {
    return this.picker.getByRole('radio', { name, exact: true });
  }

  /** Everything at once, because it changes as a whole. */
  listed(): Promise<readonly ListedColor[]> {
    return this.region.locator('ul').evaluate((list) =>
      [...list.children].map((card): ListedColor => {
        const name = card.querySelector('button')?.getAttribute('aria-label')?.replace(/, .*/, '') ?? '';
        const rows = [...card.querySelectorAll('li')].filter(({ clientHeight }) => clientHeight > 0);
        return [name, ...rows.map((row) => Number(/^Strip (\d+)/.exec(row.textContent)?.[1] ?? 0))];
      }),
    );
  }
  async counts(): Promise<readonly string[]> {
    return this.region
      .locator('ul')
      .evaluate((list) =>
        [...list.children].map((card) => card.querySelector('button')?.getAttribute('aria-label') ?? ''),
      );
  }

  /** What the canvas shows, by the number of the strip. */
  async canvas(): Promise<ReadonlyMap<number, StripOnScreen>> {
    // Strips have their numbers in the order of the drawing as long as there is only one group.
    return new Map((await stripsOf(this.editor)).map((strip, i) => [i + 1, strip]));
  }
  /** The strips that have an outline, while the others don't: those that something beside the canvas is about. */
  async pointedOut(): Promise<readonly number[]> {
    const outlined = await this.editor.canvas
      .locator('path[data-strip]')
      .evaluateAll((paths) => paths.map((path) => getComputedStyle(path).stroke !== 'none'));
    return outlined.every(Boolean) ? [] : outlined.flatMap((is, i) => (is ? [i + 1] : []));
  }
  async colorOf(strip: number): Promise<string | undefined> {
    return (await this.canvas()).get(strip)?.color;
  }

  /** Clicks on strips on the canvas. */
  async paint(...strips: readonly number[]): Promise<void> {
    for (const strip of strips) {
      const { on } = at([...(await this.canvas()).values()], strip - 1);
      await this.page.mouse.click(on.x, on.y);
    }
  }
  /** Where the mouse is on nothing. */
  async moveAway(): Promise<void> {
    const { width, height } = this.page.viewportSize() ?? { width: 1440, height: 900 };
    await this.page.mouse.move(width - 20, height - 20);
  }
  /** Chooses a color in the open picker and closes it. */
  async choose(color: string): Promise<void> {
    if (color.startsWith('#')) {
      await this.field.fill(color);
      await this.field.press('Enter');
    } else {
      await this.swatch(color).click();
    }
    await this.page.keyboard.press('Escape');
    await expect(this.picker).toHaveCount(0);
  }
  /** Makes a color the brush. */
  async pickBrush(color: string): Promise<void> {
    await this.otherColor.click();
    await this.choose(color);
  }

  /**
   * The library winds up a drag for some frames after the list is as before, and takes no other press in that time. Only a test is
   * so quick that it notices.
   */
  async isReadyToDrag(): Promise<void> {
    await expect(this.page.locator('[data-dnd-dragging]')).toHaveCount(0);
    await this.nextFrames();
  }
  private async nextFrames(): Promise<void> {
    await this.page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
  }
  /** Holds the row of a strip with the mouse. */
  async lift(strip: number): Promise<void> {
    await this.isReadyToDrag();
    await this.row(strip).scrollIntoViewIfNeeded();
    const { x, y } = await middleOf(this.row(strip));
    await this.page.mouse.move(x, y);
    await this.page.mouse.down();
    // It takes a few pixels, so that a click is still a click.
    await this.page.mouse.move(x, y + 8, { steps: 4 });
    await expect(this.landing).toHaveCount(1);
  }
  /** Moves a held row over something in the list. */
  async over(part: Locator): Promise<void> {
    const { x, y } = await middleOf(part);
    await this.page.mouse.move(x, y, { steps: 6 });
  }
  /** Moves a held row to a place among the strips of an open color, counted from 0. */
  async overPlace(color: string, place: number): Promise<void> {
    const rows = this.card(color).locator('ol');
    // The list moves a little when the row leaves one color for another.
    await expect(async () => {
      const box = await rows.boundingBox();
      const view = await this.region.boundingBox();
      const { height } = (await this.lifted.boundingBox()) ?? { height: 0 };
      if (!box || !view) throw new Error(`${color} is closed`);
      // If the place is further up or down, the list scrolls there while the row is held at its end.
      const [top, bottom] = [view.y + height / 2, view.y + view.height - height / 2];
      const y = Math.min(Math.max(box.y + (place + 0.5) * height, top), bottom);
      await this.page.mouse.move(box.x + 80, y, { steps: 4 });
      // The list follows a frame later, and later still while 3D is prepared.
      await this.nextFrames();
      const at = await rows.evaluate((list) =>
        [...list.children]
          .filter(({ clientHeight }) => clientHeight > 0)
          .findIndex((row) => row.matches('[data-landing]')),
      );
      expect(at).toBe(place);
    }).toPass();
  }
  /** Where a held row would land: room for it, or a mark on a closed color. */
  get landing(): Locator {
    return this.region.locator('[data-landing]');
  }
  /** The row that follows the mouse. */
  get lifted(): Locator {
    return this.page.locator('[data-dnd-overlay] > *');
  }
}
