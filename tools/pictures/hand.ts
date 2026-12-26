import type { Locator, Page } from '@playwright/test';
import type { Place } from '../../tests/e2e/support/editorPage.ts';
import { boxOf } from './scene.ts';
import { keepNow } from './settled.ts';

export const PICTURES_PER_SECOND = 25;
/** ms. The app does more after a press or a release than after a move, and the clip doesn't show how long that takes. */
const REACTION = 150;
/**
 * ms. The canvas takes the wheel as still if nothing comes for 150 ms, and draws its lines again. With this, it does so after
 * each step, and otherwise sometimes after one and sometimes not.
 */
const WHEEL_END = 200;

/** Moves the mouse for a clip, as slowly as people can follow, and has a picture taken at each step. */
export class Hand {
  readonly #page: Page;
  readonly #take: () => Promise<void>;
  #at: Place = { x: 0, y: 0 };

  constructor(page: Page, take: () => Promise<void>) {
    this.#page = page;
    this.#take = take;
  }

  async moveTo(target: Place | Locator, seconds = 0.8): Promise<void> {
    const to = await placeOf(target);
    const from = this.#at;
    const steps = Math.max(1, Math.round(seconds * PICTURES_PER_SECOND));
    for (let step = 1; step <= steps; step++) {
      // It starts and ends slowly, as a hand does.
      const share = (1 - Math.cos((Math.PI * step) / steps)) / 2;
      await this.#page.mouse.move(from.x + (to.x - from.x) * share, from.y + (to.y - from.y) * share);
      await this.#take();
    }
    this.#at = to;
  }
  async press(): Promise<void> {
    await this.#page.mouse.down();
    await this.#page.waitForTimeout(REACTION);
    await this.wait(0.2);
  }
  async release(): Promise<void> {
    await this.#page.mouse.up();
    await this.#page.waitForTimeout(REACTION);
    await keepNow(this.#page);
    await this.wait(0.2);
  }
  async click(target: Place | Locator, seconds?: number): Promise<void> {
    await this.moveTo(target, seconds);
    await this.press();
    await this.release();
  }
  async drag(from: Place | Locator, to: Place | Locator, seconds = 1.2): Promise<void> {
    await this.moveTo(from);
    await this.press();
    await this.moveTo(to, seconds);
    await this.release();
  }
  /** Turns the wheel. Up is negative. */
  async scroll(px: number, seconds = 0.8): Promise<void> {
    const steps = Math.round(seconds * PICTURES_PER_SECOND);
    for (let step = 0; step < steps; step++) {
      await this.#page.mouse.wheel(0, px / steps);
      await this.#page.waitForTimeout(WHEEL_END);
      await this.#take();
    }
  }
  /** So that people can see what has happened. */
  async wait(seconds: number): Promise<void> {
    for (let i = 0; i < seconds * PICTURES_PER_SECOND; i++) await this.#take();
  }
}

async function placeOf(target: Place | Locator): Promise<Place> {
  if (!('boundingBox' in target)) return target;
  const { x, y, width, height } = await boxOf(target);
  return { x: x + width / 2, y: y + height / 2 };
}

/** Pictures of a window have no mouse in them, so the page of a clip gets one. It is smaller while it is pressed. */
export function showMouse(): void {
  addEventListener('DOMContentLoaded', () => {
    const mouse = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    mouse.setAttribute('viewBox', '0 0 24 24');
    mouse.style.cssText =
      'position:fixed;z-index:2147483647;left:0;top:0;width:28px;height:28px;pointer-events:none;translate:-99px 0;transform-origin:0 0';
    mouse.innerHTML =
      '<path d="M1 1v17l4.6-4.2 2.9 6.9 3.3-1.4-2.9-6.8h6.3z" fill="#18212f" stroke="#fff" stroke-width="1.5"/>';
    // Next to the page, so that nothing in it changes.
    document.documentElement.append(mouse);
    addEventListener(
      'pointermove',
      ({ clientX, clientY }) => {
        mouse.style.translate = `${clientX}px ${clientY}px`;
      },
      true,
    );
    addEventListener('pointerdown', () => (mouse.style.scale = '0.85'), true);
    addEventListener('pointerup', () => (mouse.style.scale = ''), true);
  });
}
