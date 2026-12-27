import sharp from 'sharp';
import { expect, test } from 'vitest';
import { DESIGNS } from '../../src/site/gallery/designs.ts';
import { type Line, stripsOf } from '../../tools/overlays/design.ts';
import { fitted, papersIn } from '../../tools/overlays/fit.ts';
import {
  downwards,
  type Homography,
  homographyFrom,
  type Place,
  seen,
  sightingsAt,
} from '../../tools/overlays/homography.ts';
import { OVERLAYS } from '../../tools/overlays/list.ts';
import { linesOnPhoto } from '../../tools/overlays/picture.ts';

const at = (x: number, y: number): Place => ({ x, y });
const [WIDTH, HEIGHT] = [1200, 900];
const MIDDLE = at(WIDTH / 2, HEIGHT / 2);

/** A camera 1000 px above a table and tilted by 35°, that sees places `below` px under the design, too. */
function camera(below = 0): Homography {
  const [zoom, away, tilt, turn] = [1100, 1000, (35 * Math.PI) / 180, 0.4];
  const [cos, sin] = [Math.cos(tilt), Math.sin(tilt)];
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  // Of x, of y, and of the middle of the design at 300, 300: right, down and away from the camera.
  const [xs, ys] = [
    [c, s * cos, -s * sin],
    [-s, c * cos, -c * sin],
  ] as const;
  const middle = [0, below * sin, away + below * cos] as const;
  const origin = middle.map((value, i) => value - 300 * (xs[i] ?? 0) - 300 * (ys[i] ?? 0));
  const row = (i: number, by: number, move: number) =>
    [xs, ys, origin].map((column) => ((column[i] ?? 0) * by + move * (column[2] ?? 0)) / (origin[2] ?? 1));
  return [...row(0, zoom, MIDDLE.x), ...row(1, zoom, MIDDLE.y), ...row(2, 1, 0)] as unknown as Homography;
}

const CORNERS = [at(50, 50), at(550, 50), at(550, 550), at(50, 550)];
const exists = (matrix: Homography | null): Homography => {
  if (!matrix) throw new Error('There is none');
  return matrix;
};
const roughly = (matrix: Homography, off: number) =>
  exists(
    homographyFrom(
      CORNERS.flatMap((place, i) => {
        const { x, y } = seen(matrix, place);
        return sightingsAt(place, at(x + (i % 2 ? off : -off), y + (i > 1 ? off : -off)));
      }),
    ),
  );
/** px, at the corner where it is most. */
const offBy = (one: Homography, other: Homography) =>
  Math.max(
    ...CORNERS.map((place) => {
      const [a, b] = [seen(one, place), seen(other, place)];
      return Math.hypot(a.x - b.x, a.y - b.y);
    }),
  );

const [RED, BLUE] = ['#d8292f', '#1f57a4'];
/** Two times five strips that cross, with a crease in each. */
const LINES: readonly Line[] = [80, 190, 300, 410, 520].flatMap((side) => [
  { from: at(40, side), to: at(300, side + 30), paper: RED },
  { from: at(300, side + 30), to: at(560, side), paper: RED },
  { from: at(side, 40), to: at(side - 30, 300), paper: BLUE },
  { from: at(side - 30, 300), to: at(side, 560), paper: BLUE },
]);

/** Paper that stands on a table. */
function photoOf(lines: readonly Line[]) {
  const [upper, lower] = [camera(), camera(16)];
  const sides = lines.map(({ from, to, paper }) => {
    const corners = [seen(upper, from), seen(upper, to), seen(lower, to), seen(lower, from)];
    return `<polygon fill="${paper}" points="${corners.map(({ x, y }) => `${x},${y}`).join(' ')}"/>`;
  });
  return sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}"><rect width="100%" height="100%" fill="#eee4e0"/>${sides.join('')}</svg>`,
    ),
  );
}

test('four places say how a camera sees all others', () => {
  const found = roughly(camera(), 0);
  for (const place of [at(0, 0), at(300, 310), at(700, 120)]) {
    const [one, other] = [seen(found, place), seen(camera(), place)];
    expect(one.x).toBeCloseTo(other.x, 6);
    expect(one.y).toBeCloseTo(other.y, 6);
  }
});

test('four places on one line say nothing', () => {
  const places = [0, 1, 2, 3].flatMap((i) => sightingsAt(at(i * 100, i * 50), at(i * 90, i * 40)));
  expect(homographyFrom(places)).toBeNull();
});

test('paper goes down to where the camera sees its lower edge', () => {
  const down = downwards(camera(), MIDDLE);
  for (const place of CORNERS) {
    const [upper, lower] = [seen(camera(), place), seen(camera(1), place)];
    const length = Math.hypot(lower.x - upper.x, lower.y - upper.y);
    const { x, y } = down(upper);
    expect(x).toBeCloseTo((lower.x - upper.x) / length, 2);
    expect(y).toBeCloseTo((lower.y - upper.y) / length, 2);
  }
});

test('places that are 15 px off are enough to find the upper edges of the paper', async () => {
  const rough = roughly(camera(), 15);
  expect(offBy(rough, camera())).toBeGreaterThan(20);
  const { matrix, offs, found } = fitted(rough, LINES, await papersIn(photoOf(LINES), [RED, BLUE]));
  expect(offBy(matrix, camera())).toBeLessThan(0.5);
  expect(offs[Math.floor(offs.length / 2)]).toBeLessThan(0.2);
  expect(found).toBeGreaterThan(0.9);
});

test('a photo without the strips is an error, and not a bad fit', async () => {
  const papers = await papersIn(photoOf([]), [RED, BLUE]);
  expect(() => fitted(camera(), LINES, papers)).toThrow(/Are the places right/);
});

test('the lines on a photo are where the camera sees them, and go on around creases', () => {
  const beside = { from: at(5000, 0), to: at(5100, 0), paper: RED };
  const svg = linesOnPhoto([...LINES, beside], camera(), { width: WIDTH, height: HEIGHT }, { title: 'Test' });
  const [, path = ''] = svg.match(/ d="([^"]*)"/) ?? [];
  // One for each strip. What is beside the photo isn't drawn.
  expect(path.match(/M/g)).toHaveLength(LINES.length / 2);
  const [x, y] = path.slice(1).split(/[ L]/).map(Number);
  const start = seen(camera(), at(40, 80));
  expect(x).toBeCloseTo(start.x, 0);
  expect(y).toBeCloseTo(start.y, 0);
});

test.each(OVERLAYS.map((overlay) => [overlay.id, overlay] as const))(
  '%s has all that a drawing on its photo needs',
  async (id, overlay) => {
    expect(DESIGNS.map((design) => design.id)).toContain(id);
    // This also finds a color without its paper.
    const strips = await stripsOf(overlay);
    expect(strips.pieces.length).toBeGreaterThan(0);
    // The places are seen as they are, and not in a mirror.
    const matrix = exists(
      homographyFrom((overlay.places ?? []).flatMap(([place, photo]) => sightingsAt(place, photo))),
    );
    const [a, b, , d, e] = matrix;
    expect(a * e - b * d).toBeGreaterThan(0);
    if (!overlay.repeats) return;
    const { middle, side } = overlay.repeats;
    // What is in the square in the middle of the design is in one next to it, too. At the rim, some strips end early.
    const middles = strips.lines.map(({ from, to, paper }) => ({
      ...{ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, paper },
    }));
    const inside = middles.filter(
      ({ x, y }) => Math.max(Math.abs(x - middle.x), Math.abs(y - middle.y)) < side / 2,
    );
    expect(inside.length).toBeGreaterThan(20);
    for (const { x, y, paper } of inside) {
      const isThere = (line: (typeof middles)[number]) =>
        line.paper === paper && Math.abs(Math.abs(line.x - x) - side) < 0.01 && Math.abs(line.y - y) < 0.01;
      expect(middles.some(isThere)).toBe(true);
    }
  },
);
