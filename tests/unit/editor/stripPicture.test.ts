import sharp from 'sharp';
import { describe, expect, test } from 'vitest';
import { defined, hexColor } from '../../../src/core/brand.ts';
import { contains } from '../../../src/core/geometry/polygon.ts';
import { apply, compose, type Point, scaling, translation } from '../../../src/core/geometry/space.ts';
import { midpoint } from '../../../src/core/geometry/vector.ts';
import { type Design, EMPTY_DESIGN } from '../../../src/core/model/design.ts';
import type { Box } from '../../../src/editor/drawing/box.ts';
import {
  partInView,
  sizeOf,
  sizeWith,
  stripPicture,
  wholeDesign,
} from '../../../src/editor/strips/picture.ts';
import { type ShownStrip, stripAt, stripViewOf } from '../../../src/editor/tracing/stripView.ts';
import { UNPAINTED } from '../../../src/editor/tracing/swatches.ts';
import { mustRun } from '../../support/commands.ts';
import { idSource, openExact, openExactText } from '../../support/compare.ts';
import { corpusText } from '../../support/recordings.ts';
import { themeColor } from '../../support/themeColors.ts';

const DESIGNS = ['gallery/festival_colored', 'starter/hexagons', 'old/labyrinth_two_groups'];

const whole = (design: Design): Box => defined(wholeDesign(stripViewOf(design)), 'part');
const pictureOf = (design: Design, title = 'test'): string =>
  stripPicture(stripViewOf(design), whole(design), { title });
const BOTH = DESIGNS.flatMap((name) => [[name, 'light'] as const, [name, 'dark'] as const]);
const count = (text: string, part: RegExp) => [...text.matchAll(part)].length;

/** Where the corners of a strip are on the canvas, piece by piece. */
function onCanvas({ groups }: Design, { ref, drawn }: ShownStrip): readonly (readonly Point<'canvas'>[])[] {
  const { toCanvas } = defined(
    groups.find(({ id }) => id === ref.group),
    'group',
  );
  return drawn.outline.map((piece) => piece.map((corner) => apply(toCanvas, corner)));
}

describe('the part that a picture shows', () => {
  test.each(DESIGNS)('has all strips of %s, and some room around them', (name) => {
    const design = openExact(name);
    const { left, top, right, bottom } = whole(design);
    const corners = stripViewOf(design).strips.flatMap((strip) => onCanvas(design, strip).flat());
    const [xs, ys] = [corners.map(({ x }) => x), corners.map(({ y }) => y)];
    const free = [
      Math.min(...xs) - left,
      Math.min(...ys) - top,
      right - Math.max(...xs),
      bottom - Math.max(...ys),
    ];
    const longer = Math.max(right - left, bottom - top);
    for (const side of free) {
      expect(side / longer).toBeGreaterThan(0.02);
      expect(side / longer).toBeLessThan(0.05);
    }
  });

  test('is none without strips', () => {
    expect(wholeDesign(stripViewOf(EMPTY_DESIGN))).toBeNull();
  });

  test('can be what is on the screen', () => {
    const view = compose(translation<'screen'>(30, -40), scaling<'canvas', 'screen'>(2));
    expect(partInView(view, { width: 800, height: 600 })).toEqual({
      left: -15,
      top: 20,
      right: 385,
      bottom: 320,
    });
  });

  test('has whole px as a PNG, also if it is very thin', () => {
    const box = (width: number, height: number): Box => ({
      left: 5,
      top: 5,
      right: 5 + width,
      bottom: 5 + height,
    });
    expect(sizeWith(800, box(300, 200))).toEqual({ width: 800, height: 533 });
    expect(sizeWith(6400, box(0.2, 0.3))).toEqual({ width: 4267, height: 6400 });
    expect(sizeWith(800, box(5000, 1))).toEqual({ width: 800, height: 1 });
  });
});

describe('the picture', () => {
  test.each(DESIGNS)('of %s has a path for each strip, in the order of the canvas', (name) => {
    const design = openExact(name);
    const { strips } = stripViewOf(design);
    const picture = pictureOf(design);
    expect(count(picture, /<g /g)).toBe(design.groups.length);
    const inOrder = design.groups.flatMap(({ id }) => strips.filter(({ ref }) => ref.group === id));
    expect([...picture.matchAll(/<path fill="(.+?)" d="(.+?)"\/>/g)].map(([, ...path]) => path)).toEqual(
      inOrder.map(({ color, drawn }) => [color ?? UNPAINTED, drawn.path]),
    );
    // Nothing that a drawing program could stumble over.
    expect(picture).not.toMatch(/style|class|font|NaN|undefined|Infinity/);
  });

  test('is as large as the design at 1:1, unless it is told otherwise', async () => {
    const design = openExact('gallery/festival_colored');
    const { width, height } = sizeOf(whole(design));
    const natural = await sharp(Buffer.from(pictureOf(design))).metadata();
    expect(natural.width).toBeCloseTo(width, -1);
    expect(natural.height).toBeCloseTo(height, -1);
    const large = stripPicture(stripViewOf(design), whole(design), {
      title: '',
      size: { width: 1200, height: 900 },
    });
    expect(await sharp(Buffer.from(large)).metadata()).toMatchObject({ width: 1200, height: 900 });
  });

  test.each(BOTH)('of %s shows each strip in its color, on the canvas of %s mode', async (name, mode) => {
    const design = openExact(name);
    const { left, top } = whole(design);
    const picture = stripPicture(stripViewOf(design), whole(design), { title: '', mode, hasGround: true });
    const { data, info } = await sharp(Buffer.from(picture)).raw().toBuffer({ resolveWithObject: true });
    const colorAt = ({ x, y }: Point<'canvas'>) => {
      const at = (Math.floor(y - top) * info.width + Math.floor(x - left)) * info.channels;
      return `#${data.toString('hex', at, at + 3).toUpperCase()}`;
    };
    // Not right at the edge, which can lie within a px.
    expect(colorAt({ x: left + 3, y: top + 3 })).toBe(themeColor('canvas', mode).toUpperCase());
    const view = stripViewOf(design);
    let seen = 0;
    for (const strip of view.strips) {
      // Far enough from the edges that no px there has a part of the outline.
      const inside = onCanvas(design, strip)
        .flatMap((piece) =>
          piece.flatMap((a, i) => piece.slice(i + 2).map((b) => ({ piece, at: midpoint([a, b]) }))),
        )
        .find(
          ({ piece, at }) =>
            stripAt(view, at, 0) === strip &&
            [-1.5, 1.5].every((dx) =>
              [-1.5, 1.5].every((dy) => contains(piece, { x: at.x + dx, y: at.y + dy })),
            ),
        );
      if (!inside) continue;
      expect(colorAt(inside.at)).toBe(strip.color ?? UNPAINTED);
      seen++;
    }
    expect(seen).toBeGreaterThan(view.strips.length / 2);
  });

  test('has outlines only if the design has them', () => {
    const design = openExact('gallery/festival_colored');
    const without = mustRun(design, { kind: 'setSettings', settings: { outline: false } }, idSource());
    expect(pictureOf(design)).toContain(`stroke="${themeColor('strip-line', 'light')}" stroke-width="0.5"`);
    expect(pictureOf(without)).not.toContain('stroke');
  });

  test('has nothing behind the strips unless it is told otherwise', async () => {
    const { data } = await sharp(Buffer.from(pictureOf(openExact('starter/hexagons'))))
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect([...data.subarray(0, 4)]).toEqual([0, 0, 0, 0]);
  });

  test('has a light line around dark strips in dark mode, and says it so that any program knows it', () => {
    const text = corpusText('gallery/festival_colored').replaceAll(/#F44336/gi, '#1A237E');
    const design = openExactText(text);
    const view = stripViewOf(design);
    const [light, dark] = (['light', 'dark'] as const).map((mode) =>
      stripPicture(view, whole(design), { title: '', mode }),
    ) as [string, string];
    const own = [...dark.matchAll(/fill="(.+?)" stroke="(.+?)"/g)].map(([, ...colors]) => colors.join());
    expect(own).toHaveLength(view.strips.filter(({ color }) => color === hexColor('#1A237E')).length);
    const line = themeColor('dark-strip-line', 'dark');
    expect(new Set(own)).toEqual(new Set([`#1A237E,${line}`]));
    expect(light).toBe(dark.replaceAll(` stroke="${line}"`, ''));
    // Many programs don't know variables, and none knows where the file was made.
    for (const picture of [light, dark]) expect(picture).not.toMatch(/var\(|--|<style|@media|light-dark/);
  });

  test('can have any title', async () => {
    const design = openExact('starter/hexagons');
    const title = `<Tom> & "Ünal" 星 🌟 \u0007\uffff]]>`;
    const picture = pictureOf(design, title);
    expect(picture).toContain('<title>&lt;Tom&gt; &amp; "Ünal" 星 🌟 ]]&gt;</title>');
    // Programs refuse an SVG that isn't sound XML.
    await expect(sharp(Buffer.from(picture)).metadata()).resolves.toMatchObject({ format: 'svg' });
  });
});
