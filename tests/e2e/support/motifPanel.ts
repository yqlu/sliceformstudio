import type { Locator, Page } from '@playwright/test';
import type { EditorPage, Place } from './editorPage.ts';

/** A strand as the drawing has it: its corners, from end to end, in px on the tile. */
export type DrawnStrand = readonly Place[];

/** The panel in which someone edits the motif of a tile. */
export class MotifPanel {
  readonly editor: EditorPage;
  readonly page: Page;
  readonly region: Locator;
  /** The large drawing of the tile. */
  readonly drawing: Locator;
  readonly apply: Locator;
  readonly cancel: Locator;

  constructor(editor: EditorPage) {
    this.editor = editor;
    this.page = editor.page;
    this.region = this.page.locator('aside').getByRole('region').first();
    this.drawing = this.region.getByRole('group', { name: 'Drawing of the tile' });
    this.apply = this.region.getByRole('button', { name: 'Apply' });
    this.cancel = this.region.getByRole('button', { name: 'Cancel' });
  }

  /** `tile` is the place of the tile in the palette. */
  async open(tile: number): Promise<void> {
    await this.editor.pencil(tile).click();
    await this.drawing.waitFor();
  }

  motif(name: string): Locator {
    return this.region
      .getByRole('radiogroup', { name: 'Motif', exact: true })
      .getByRole('radio', { name, exact: true });
  }
  field(name: string): Locator {
    return this.region.getByRole('textbox', { name, exact: true });
  }
  slider(name: string): Locator {
    return this.region.getByRole('slider', { name, exact: true });
  }
  async type(name: string, value: number | string): Promise<void> {
    await this.field(name).fill(String(value));
    await this.field(name).press('Enter');
    await this.drawn();
  }
  /** The canvas shows a change in the next frame. The editor doesn't know before that there is something to undo. */
  async drawn(): Promise<void> {
    await this.page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
  }
  /** Opens or closes a part of the settings. */
  section(name: string): Locator {
    return this.region.locator('summary').filter({ hasText: name });
  }

  /** Moves a control point with the arrow keys. `by` is in px on the tile, in steps of 0.5. */
  async nudge(point: string, by: readonly [x: number, y: number]): Promise<void> {
    await this.slider(point).focus();
    for (const [distance, forward, back] of [
      [by[0], 'ArrowRight', 'ArrowLeft'],
      [by[1], 'ArrowDown', 'ArrowUp'],
    ] as const) {
      const key = distance > 0 ? forward : back;
      const steps = Math.abs(distance) / 0.5;
      for (let i = 0; i < Math.floor(steps / 10); i++) await this.page.keyboard.press(`Shift+${key}`);
      for (let i = 0; i < steps % 10; i++) await this.page.keyboard.press(key);
    }
    await this.drawn();
  }

  /** What the canvas draws in every copy of a tile that has no strands of its own. */
  async strands(tile: number): Promise<readonly DrawnStrand[]> {
    const paths = this.editor.canvas.locator('defs path');
    return strandsIn((await paths.nth(tile).getAttribute('d')) ?? '');
  }
}

/** The strands of a path that draws several of them. */
export const strandsIn = (path: string): readonly DrawnStrand[] =>
  path
    .split('M')
    .filter(Boolean)
    .map((strand) =>
      strand.split('L').map((corner) => {
        const [x = 0, y = 0] = corner.split(' ').map(Number);
        return { x, y };
      }),
    );
