import type { Locator, Page } from '@playwright/test';
import { defined } from '../../../src/core/brand.ts';
import { distanceToSegment } from '../../../src/core/geometry/segment.ts';
import { apply, invert, type Point } from '../../../src/core/geometry/space.ts';
import { alongEdge, type Line } from '../../../src/core/geometry/vector.ts';
import type { Design } from '../../../src/core/model/design.ts';
import { indexDesign } from '../../../src/core/model/designIndex.ts';
import { isDrawn } from '../../../src/core/model/tile.ts';
import type { FreeVariable, SegmentRef } from '../../../src/core/optimize/constraint.ts';
import { handlesOf } from '../../../src/core/optimize/handles.ts';
import { endsOf, linesOf } from '../../../src/core/optimize/lines.ts';
import { placeOf } from '../../../src/editor/adjusting/spots.ts';
import type { EditorPage, Place } from './editorPage.ts';
import { expect } from './test.ts';

/** px on the screen that a line should at least be long, so that a hand can tell its parts apart. */
const LONG_ENOUGH = 100;

/** "Adjust lines" as someone uses it who knows which lines of the design are wanted. */
export class LinesTool {
  readonly page: Page;
  readonly column: Locator;
  readonly list: Locator;
  readonly #editor: EditorPage;
  /** Taps and drags with a finger, and not with the mouse. The view still moves with the mouse. */
  usesFinger = false;

  constructor(editor: EditorPage) {
    this.#editor = editor;
    this.page = editor.page;
    this.column = this.page.getByRole('region', { name: 'Adjust lines' });
    this.list = this.column.getByRole('region', { name: 'Constraints' });
  }

  async open(): Promise<void> {
    await this.#editor.button('Adjust lines').click();
    await expect(this.column).toBeVisible();
  }

  get adjust(): Locator {
    return this.list.getByRole('button', { name: 'Adjust', exact: true });
  }
  get stop(): Locator {
    return this.list.getByRole('button', { name: 'Stop', exact: true });
  }
  offer(name: string): Locator {
    return this.column.getByRole('button', { name: new RegExp(`^${name}`) });
  }
  /** Counted from 1, as on the screen. */
  row(number: number): Locator {
    return this.list.getByRole('listitem').nth(number - 1);
  }
  rowButton(number: number): Locator {
    return this.row(number).getByRole('button').first();
  }

  /** Presses the button and waits until the list says what came out. */
  async run(): Promise<void> {
    await this.adjust.click();
    await this.isDone();
  }
  async isDone(): Promise<void> {
    await expect(
      this.list.getByText(
        /^(All of them are met|This is the closest|Nothing better|All constraints on existing|Not all constraints)/,
      ),
    ).toBeVisible({ timeout: 20_000 });
  }

  /** From the canvas to the window. */
  async #toWindow(): Promise<(at: Point<'canvas'>) => Place> {
    const { a, d, e, f } = await this.#editor.canvas.locator('svg > g').evaluate((world) => {
      const matrix = world instanceof SVGGraphicsElement ? world.getScreenCTM() : null;
      if (!matrix) throw new Error('Not in the drawing');
      return { a: matrix.a, d: matrix.d, e: matrix.e, f: matrix.f };
    });
    return ({ x, y }) => ({ x: a * x + e, y: d * y + f });
  }

  /** Zooms in until all of a line can be seen well, and brings it to the middle. */
  async show(design: Design, line: SegmentRef): Promise<void> {
    const ends = placeOf(indexDesign(design), line);
    const { middle, width, height } = await this.#editor.canvasBox();
    const { mouse } = this.page;
    for (let i = 0; i < 30; i++) {
      const toWindow = await this.#toWindow();
      const [from, to] = ends.map(toWindow);
      if (!from || !to) return;
      const at = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
      const long = Math.hypot(to.x - from.x, to.y - from.y);
      const [byX, byY] = [middle.x - at.x, middle.y - at.y];
      if (Math.hypot(byX, byY) > 40) {
        const start = {
          x: middle.x - Math.sign(byX) * width * 0.35,
          y: middle.y - Math.sign(byY) * height * 0.3,
        };
        const [limitX, limitY] = [width * 0.7, height * 0.6];
        const step = {
          x: Math.max(-limitX, Math.min(limitX, byX)),
          y: Math.max(-limitY, Math.min(limitY, byY)),
        };
        await mouse.move(start.x, start.y);
        // This button always pans, also on the end of a picked line.
        await mouse.down({ button: 'middle' });
        await mouse.move(start.x + step.x, start.y + step.y, { steps: 3 });
        await mouse.up({ button: 'middle' });
      } else if (long < LONG_ENOUGH) {
        await mouse.move(middle.x, middle.y);
        await mouse.wheel(0, -120 * Math.min(6, Math.max(1, Math.round(Math.log2(LONG_ENOUGH / long) * 2))));
        await this.page.waitForTimeout(60);
      } else {
        return;
      }
    }
    throw new Error('The line can’t be brought into view');
  }

  /** Puts the mouse on a line where no other one is near. */
  async point(design: Design, line: SegmentRef): Promise<Place> {
    const whole = wholeLine(design, line);
    await this.show(design, whole);
    const place = (await this.#toWindow())(placeOnlyOn(design, whole));
    if (!this.usesFinger) await this.page.mouse.move(place.x, place.y);
    return place;
  }

  /** Clicks a line, and then drags its ends if only a part of it is wanted. */
  async pick(design: Design, segment: SegmentRef): Promise<void> {
    const place = await this.point(design, segment);
    await this.#press(place);
    const whole = wholeLine(design, segment);
    if (segment.from !== whole.from)
      await this.#dragEnd(design, whole, 'from', { ...whole, from: segment.from });
    if (segment.to !== whole.to) await this.#dragEnd(design, whole, 'to', { ...whole, to: segment.to });
  }

  /** Drags the later end of a picked line to another place on it. */
  async dragEnd(
    design: Design,
    line: SegmentRef,
    to: number,
    meanwhile?: () => Promise<void>,
  ): Promise<void> {
    await this.#dragEnd(design, line, 'to', { ...line, to }, meanwhile);
  }

  async #dragEnd(
    design: Design,
    line: SegmentRef,
    end: 'from' | 'to',
    wanted: SegmentRef,
    meanwhile?: () => Promise<void>,
  ): Promise<void> {
    const [index, toWindow] = [indexDesign(design), await this.#toWindow()];
    const placeIn = (segment: SegmentRef) => toWindow(placeOf(index, segment)[end === 'from' ? 0 : 1]);
    const [from, to] = [placeIn(line), placeIn(wanted)];
    if (this.usesFinger) await this.#editor.touch([{ from, to }]);
    else await this.#editor.drag(from, to, meanwhile ? { meanwhile } : {});
  }

  /** On a point that is there. */
  async tapEnd(design: Design, line: SegmentRef, end: 'from' | 'to'): Promise<void> {
    await this.show(design, line);
    const toWindow = await this.#toWindow();
    await this.#press(toWindow(placeOf(indexDesign(design), line)[end === 'from' ? 0 : 1]));
  }

  #press({ x, y }: Place): Promise<void> {
    return this.usesFinger ? this.page.touchscreen.tap(x, y) : this.page.mouse.click(x, y);
  }

  /** Makes a point filled or hollow, with a click if it isn't already. */
  async setPoint(
    design: Design,
    segment: SegmentRef,
    variable: FreeVariable,
    mayMove: boolean,
  ): Promise<void> {
    const handles = handlesOf(design, segment);
    if (!handles.ok) throw new Error('No points');
    const same = JSON.stringify(variable);
    const handle = defined(
      handles.value.find((other) => JSON.stringify(other.variable) === same),
      'point',
    );
    await this.show(design, segment);
    const { x, y } = (await this.#toWindow())(handle.at);
    if ((await this.#pointAt({ x, y })) !== mayMove) await this.page.mouse.click(x, y);
    await expect.poll(() => this.#pointAt({ x, y })).toBe(mayMove);
  }

  /** Whether the point in a place is filled. null if there is none. */
  #pointAt({ x, y }: Place): Promise<boolean | null> {
    return this.#editor.canvas.locator('[data-point]').evaluateAll(
      (points, [left, top]) => {
        const here = points.find((point) => {
          const box = point.getBoundingClientRect();
          return Math.hypot(box.x + box.width / 2 - left, box.y + box.height / 2 - top) < 1.5;
        });
        return here ? here.getAttribute('data-point') === 'moves' : null;
      },
      [x, y] as const,
    );
  }
}

/** From corner to corner. */
export function wholeLine(design: Design, { strand, from, to }: SegmentRef): SegmentRef {
  const { def } = indexDesign(design).tile(strand.tile);
  if (!isDrawn(def)) throw new Error('A tile with a motif was expected');
  const whole = defined(
    linesOf(def).find((line) => line.strand === strand.strand && line.from <= from && to <= line.to),
    'line',
  );
  return { strand, from: whole.from, to: whole.to };
}

/** The place on a line that is furthest from all others of its tile. */
function placeOnlyOn(design: Design, line: SegmentRef): Point<'canvas'> {
  const index = indexDesign(design);
  const placed = index.tile(line.strand.tile);
  const { def } = placed;
  if (!isDrawn(def)) throw new Error('A tile with a motif was expected');
  const ends: Line<'canvas'> = placeOf(index, line);
  const others = linesOf(def).filter(
    (other) => other.strand !== line.strand.strand || other.from !== line.from,
  );
  const farFromOthers = (at: Point<'canvas'>): number => {
    const point = apply(invert(index.toCanvas(placed)), at);
    return Math.min(...others.map((other) => distanceToSegment(point, endsOf(def, other))));
  };
  const places = Array.from({ length: 17 }, (_, i) => alongEdge(ends, 0.1 + i * 0.05));
  const far = places.map(farFromOthers);
  return defined(places[far.indexOf(Math.max(...far))], 'place');
}
