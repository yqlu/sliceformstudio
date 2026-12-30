import * as fc from 'fast-check';
import { Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { apply, compose, type Point, point, scaling, translation } from '../../../src/core/geometry/space.ts';
import { PaperCamera, type Part, shapedAs } from '../../../src/editor/canvas/paper/PaperCamera.ts';

/** px of the design, with y up, and the height of the paper. */
const BOX = { left: -200, right: 400, bottom: -150, top: 250 };
const HEIGHT = 30;
const MIDDLE = new Vector3(100, 50, HEIGHT / 2);
const WINDOW = { width: 1200, height: 800 };
/** px at the bottom, where the bars are. */
const BARS = 76;

const reducedMotion = (matches: boolean) => vi.stubGlobal('matchMedia', () => ({ matches }));
beforeEach(() => reducedMotion(true));
afterEach(() => vi.unstubAllGlobals());

function cameraIn({ width, height } = WINDOW, box = BOX): PaperCamera {
  const camera = new PaperCamera();
  camera.setSize(width, height);
  camera.setBox(box, HEIGHT, false);
  return camera;
}
/** Where a place is in the window, in px from its middle, with y down. */
function inWindow({ matrices: { view, lens } }: PaperCamera, place: Vector3, { width, height } = WINDOW) {
  const seen = place.clone().applyMatrix4(view).applyMatrix4(lens);
  return { x: (seen.x * width) / 2, y: (-seen.y * height) / 2 };
}
/** What can be seen there, as far away as the middle of its turns. */
function placeAt({ matrices: { view, lens } }: PaperCamera, x: number, y: number, pivot = MIDDLE): Vector3 {
  const { z } = pivot.clone().applyMatrix4(view).applyMatrix4(lens);
  const seen = new Vector3((2 * x) / WINDOW.width, (-2 * y) / WINDOW.height, z);
  return seen.applyMatrix4(lens.clone().invert()).applyMatrix4(view.clone().invert());
}
/** Which way is up from the table, as the camera sees it: x to the right, y up, z to the camera. */
const upIn = ({ matrices: { view } }: PaperCamera) => new Vector3(0, 0, 1).transformDirection(view);

const corners = (box = BOX) =>
  [box.left, box.right].flatMap((x) =>
    [box.bottom, box.top].flatMap((y) => [0, HEIGHT].map((z) => new Vector3(x, y, z))),
  );
const drag = fc.tuple(fc.integer({ min: -600, max: 600 }), fc.integer({ min: -600, max: 600 }));

describe('all of a design is in view', () => {
  const shapes = {
    'a wide design': BOX,
    'a band': { left: 0, right: 3000, bottom: 0, top: 90 },
    'a tower': { left: 0, right: 80, bottom: 0, top: 2000 },
  };
  for (const [name, box] of Object.entries(shapes)) {
    test.each([
      [1440, 900],
      [768, 1024],
      [375, 667],
    ])(`${name} in a window of %i × %i px`, (width, height) => {
      const camera = cameraIn({ width, height }, box);
      const places = corners(box).map((corner) => inWindow(camera, corner, { width, height }));
      for (const { x, y } of places) {
        expect(Math.abs(x)).toBeLessThan(width / 2);
        expect(y).toBeGreaterThan(-height / 2);
        expect(y).toBeLessThan(height / 2 - BARS);
      }
      // And it is no smaller than it has to be.
      const across = Math.max(...places.map(({ x }) => x)) - Math.min(...places.map(({ x }) => x));
      const down = Math.max(...places.map(({ y }) => y)) - Math.min(...places.map(({ y }) => y));
      expect(Math.max(across / width, down / (height - BARS))).toBeGreaterThan(0.6);
    });
  }

  test.each([
    ...Object.entries(shapes),
    ['one with thousands of tiles', { left: 0, right: 20000, bottom: 0, top: 20000 }] as const,
  ])('from as far away as someone can get: %s, however it is turned', (_, box) => {
    for (const { width, height } of [WINDOW, { width: 768, height: 1024 }, { width: 375, height: 667 }]) {
      const camera = cameraIn({ width, height }, box);
      for (let i = 0; i < 40; i++) camera.zoomBy(1 / 1.4);
      for (const tip of [0, 60, 60, -400]) {
        camera.turnBy(0, tip);
        for (let turn = 0; turn < 36; turn++) {
          camera.turnBy(30, 0);
          for (const corner of corners(box)) {
            const { x, y } = inWindow(camera, corner, { width, height });
            expect(Math.abs(x)).toBeLessThan(width / 2);
            expect(Math.abs(y)).toBeLessThan(height / 2);
          }
        }
      }
    }
  });

  test('it stays so when the window changes, until someone moves the camera', () => {
    const camera = cameraIn();
    camera.setSize(400, 700);
    expect(camera.matrices).toEqual(cameraIn({ width: 400, height: 700 }).matrices);
    camera.moveBy(10, 0);
    const { view } = camera.matrices;
    camera.setSize(500, 700);
    expect(camera.matrices.view).toEqual(view);
  });
});

test('while someone looks at it, higher paper doesn’t move the table', () => {
  const camera = cameraIn();
  const { view } = camera.matrices;
  camera.setBox(BOX, 3 * HEIGHT, true);
  expect(camera.matrices.view).toEqual(view);
  // Until all of it shall be in view again.
  camera.flyToFit();
  expect(camera.matrices.view).not.toEqual(view);
});

test('it starts exactly as the flat view shows the design', () => {
  const flat = compose(translation<'screen'>(340, -120), scaling<'canvas', 'screen'>(1.7));
  const camera = cameraIn();
  camera.startAsFlat(flat);
  for (const [x, y] of [
    [0, 0],
    [310, -90],
    [-150, 140],
  ] as const) {
    const wanted: Point<'screen'> = apply(flat, point(x, y));
    // The upper edges of the paper. What is below them is a bit smaller.
    const seen = inWindow(camera, new Vector3(x, -y, HEIGHT));
    expect(seen.x + WINDOW.width / 2).toBeCloseTo(wanted.x, 6);
    expect(seen.y + WINDOW.height / 2).toBeCloseTo(wanted.y, 6);
  }
});

/** Draws as often as most screens do. Returns when the last frame was. */
function frames(camera: PaperCamera, from: number, length: number): number {
  let now = from;
  for (; now < from + length; now += 16) camera.step(now);
  return now - 16;
}

describe('a flight', () => {
  test('goes from the flat view to all of the design, and then it stands still', () => {
    reducedMotion(false);
    const camera = cameraIn();
    const { view: wanted } = camera.matrices;
    camera.startAsFlat(scaling<'canvas', 'screen'>(1));
    const flat = camera.matrices.view;
    camera.flyToFit();
    expect(camera.matrices.view).toEqual(flat);
    const end = frames(camera, 0, 400);
    expect(camera.matrices.view).not.toEqual(flat);
    expect(camera.step(end)).toBe(true);
    frames(camera, end, 500);
    camera.matrices.view.elements.forEach((value, i) => {
      expect(value).toBeCloseTo(wanted.elements[i] ?? Number.NaN, 6);
    });
    expect(camera.step(1000)).toBe(false);
  });

  test('begins with the first frame, and a slow frame holds it up, so that nobody misses a part of it', () => {
    reducedMotion(false);
    const [camera, held] = [cameraIn(), cameraIn()];
    for (const one of [camera, held]) {
      one.startAsFlat(scaling<'canvas', 'screen'>(1));
      one.flyToFit();
    }
    const flat = held.matrices.view;
    held.step(3000);
    expect(held.matrices.view).toEqual(flat);
    held.step(5000);
    camera.step(0);
    camera.step(50);
    expect(held.matrices.view).toEqual(camera.matrices.view);
  });

  test('is over in time where every frame is slow', () => {
    reducedMotion(false);
    const camera = cameraIn();
    camera.flyToFit();
    camera.step(0, true);
    expect(camera.step(500, true)).toBe(true);
    expect(camera.step(1000, true)).toBe(false);
  });

  test('is none for people who want less motion', () => {
    const camera = cameraIn();
    const { view: wanted } = camera.matrices;
    camera.startAsFlat(scaling<'canvas', 'screen'>(1));
    camera.flyToFit();
    expect(camera.matrices.view).toEqual(wanted);
    expect(camera.step(performance.now())).toBe(false);
  });

  test('ends as soon as someone takes the camera', () => {
    reducedMotion(false);
    const camera = cameraIn();
    camera.startAsFlat(scaling<'canvas', 'screen'>(1));
    camera.flyToFit();
    camera.turnBy(5, 5);
    const { view } = camera.matrices;
    expect(camera.step(performance.now() + 100)).toBe(false);
    expect(camera.matrices.view).toEqual(view);
  });
});

test('however someone turns it, it never rolls, and never gets below the table', async () => {
  await fc.assert(
    fc.property(fc.array(drag, { maxLength: 20 }), (drags) => {
      const camera = cameraIn();
      for (const [x, y] of drags) camera.turnBy(x, y);
      const up = upIn(camera);
      expect(up.x).toBeCloseTo(0, 6);
      expect(up.y).toBeGreaterThan(-1e-6);
      expect(up.z).toBeGreaterThan(0.1);
    }),
  );
});

test('the design follows the pointer: to the right, and up is lower above the table', () => {
  const camera = cameraIn();
  const near = new Vector3(MIDDLE.x, BOX.bottom, 0);
  const before = inWindow(camera, near);
  camera.turnBy(20, 0);
  expect(inWindow(camera, near).x).toBeGreaterThan(before.x);
  const { z } = upIn(camera);
  camera.turnBy(0, -20);
  expect(upIn(camera).z).toBeLessThan(z);
});

test('it turns around what is in the middle of the window', () => {
  const camera = cameraIn();
  camera.zoomBy(3);
  camera.moveBy(-90, 60);
  const before = camera.matrices.view;
  camera.turnAroundMiddle();
  // That alone changes nothing that anybody sees.
  camera.matrices.view.elements.forEach((value, i) => {
    expect(value).toBeCloseTo(before.elements[i] ?? Number.NaN, 6);
  });
  const { view } = camera.matrices;
  const back = view.clone().invert();
  const eye = new Vector3().applyMatrix4(back);
  const ahead = new Vector3(0, 0, -1).transformDirection(back);
  const inMiddle = eye.clone().addScaledVector(ahead, (HEIGHT / 2 - eye.z) / ahead.z);
  camera.turnBy(140, 60);
  const { x, y } = inWindow(camera, inMiddle);
  expect(x).toBeCloseTo(0, 6);
  expect(y).toBeCloseTo(0, 6);
});

test('what is under the pointer stays there while someone zooms, and moves with it', async () => {
  const places = fc.tuple(fc.integer({ min: -500, max: 500 }), fc.integer({ min: -350, max: 350 }));
  await fc.assert(
    fc.property(places, drag, fc.double({ min: 0.7, max: 1.6, noNaN: true }), ([x, y], by, factor) => {
      const camera = cameraIn();
      camera.turnBy(...by);
      const place = placeAt(camera, x, y);
      camera.zoomBy(factor, x, y);
      expect(inWindow(camera, place).x).toBeCloseTo(x, 4);
      expect(inWindow(camera, place).y).toBeCloseTo(y, 4);
      camera.moveBy(35, -20);
      expect(inWindow(camera, place).x).toBeCloseTo(x + 35, 4);
      expect(inWindow(camera, place).y).toBeCloseTo(y - 20, 4);
    }),
  );
});

describe('a picture', () => {
  /** Where a place is in the window that a picture shows, in px from its upper left corner. */
  const inPicture = (camera: PaperCamera, shows: 'all' | 'view', part: Part, place: Vector3) => {
    const { view, lens } = camera.pictureMatrices(shows, part);
    const seen = place.clone().applyMatrix4(view).applyMatrix4(lens);
    return { x: part.left + ((seen.x + 1) / 2) * part.width, y: part.top + ((1 - seen.y) / 2) * part.height };
  };
  const moved = () => {
    const camera = cameraIn();
    camera.turnBy(-130, 40);
    camera.zoomBy(4, 200, 100);
    return camera;
  };

  test('of what is in view shows what is on the screen', () => {
    const camera = moved();
    const part = camera.pictureWindow('view', 0);
    expect(part).toEqual({ left: 0, top: 0, ...WINDOW });
    expect(camera.pictureMatrices('view', part)).toEqual(camera.matrices);
  });

  test('of the whole design has all of it and some room, also what is lifted, wherever the camera is', () => {
    const camera = moved();
    const lift = 45;
    const part = camera.pictureWindow('all', lift);
    const places = corners().map(({ x, y, z }) =>
      inPicture(camera, 'all', part, new Vector3(x, y, z > 0 ? HEIGHT + lift : 0)),
    );
    const free = [
      Math.min(...places.map(({ x }) => x)) - part.left,
      Math.min(...places.map(({ y }) => y)) - part.top,
      part.left + part.width - Math.max(...places.map(({ x }) => x)),
      part.top + part.height - Math.max(...places.map(({ y }) => y)),
    ];
    for (const side of free) {
      expect(side / Math.max(part.width, part.height)).toBeGreaterThan(0.03);
      expect(side / Math.max(part.width, part.height)).toBeLessThan(0.06);
    }
  });

  test('isn’t squashed if the window has another shape by now, and still has all of it', () => {
    const [size, window] = [
      { width: 800, height: 490 },
      { left: 10, top: 20, width: 600, height: 1100 },
    ];
    const part = shapedAs(size, window);
    expect(part.width / part.height).toBeCloseTo(size.width / size.height, 9);
    expect(part.height).toBe(window.height);
    expect(part.left + part.width / 2).toBeCloseTo(window.left + window.width / 2, 9);
    expect(shapedAs({ width: 300, height: 550 }, window)).toEqual(window);
  });

  test('can be put together from parts', () => {
    const camera = moved();
    const whole = camera.pictureWindow('all', 0);
    const [width, height] = [whole.width / 2, whole.height / 3];
    const part = { left: whole.left + width, top: whole.top + 2 * height, width, height };
    for (const place of corners()) {
      const [there, here] = [inPicture(camera, 'all', whole, place), inPicture(camera, 'all', part, place)];
      expect(here.x).toBeCloseTo(there.x, 6);
      expect(here.y).toBeCloseTo(there.y, 6);
    }
  });
});

const widthIn = (camera: PaperCamera): number => {
  const xs = corners().map((corner) => inWindow(camera, corner).x);
  return Math.max(...xs) - Math.min(...xs);
};
test('it never zooms into the paper, or much farther away than at first', () => {
  const camera = cameraIn();
  const first = widthIn(camera);
  for (let i = 0; i < 60; i++) camera.zoomBy(1.4);
  const near = MIDDLE.clone().applyMatrix4(camera.matrices.view);
  expect(-near.z).toBeGreaterThan(2 * HEIGHT);
  for (let i = 0; i < 120; i++) camera.zoomBy(1 / 1.4);
  expect(widthIn(camera) / first).toBeGreaterThan(0.5);
  expect(widthIn(camera) / first).toBeLessThan(0.85);
});

test('from as far away as it gets, it zooms in without a jump after it was turned', () => {
  const camera = cameraIn();
  for (let i = 0; i < 20; i++) camera.zoomBy(1 / 1.4);
  for (const [x, y] of [
    [0, 300],
    [130, 0],
    [0, -600],
  ] as const) {
    camera.turnBy(x, y);
    const before = MIDDLE.clone().applyMatrix4(camera.matrices.view).z;
    camera.zoomBy(1.01);
    expect(before / MIDDLE.clone().applyMatrix4(camera.matrices.view).z).toBeCloseTo(1.01, 2);
    camera.zoomBy(1 / 1.01);
  }
});
