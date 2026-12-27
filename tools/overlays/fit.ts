import type { Sharp } from 'sharp';
import { defined } from '../../src/core/brand.ts';
import type { Line } from './design.ts';
import {
  depthAt,
  downwards,
  type Homography,
  homographyFrom,
  type Place,
  type Sighting,
  seen,
} from './homography.ts';

/** What each px of a photo has of paper of one color. */
interface PaperMap {
  readonly width: number;
  readonly height: number;
  /** How colorful it is if it has the hue of the paper, and else 0. This says exactly where a strip begins. */
  readonly amounts: Float32Array;
  /** From 0 to 1: 1 if no other paper of the design is more like it. This says which strip it is. */
  readonly likeness: Float32Array;
}

/** Degrees. Paper in the shade has another hue than in the light, but not by more than the first of these. */
const [SAME_HUE, OTHER_HUE] = [25, 45];
/**
 * From 0 to 255: how far apart the largest and the smallest of red, green and blue are in what is gray for people, and how much
 * more they are in the darkest paper.
 */
const [GRAY, COLORED] = [15, 20];

/**
 * How far apart two colors are that count as almost the same paper: in what they are made of, from 0 to 1, and in how bright they
 * are, as a logarithm. In the shade, paper gets much darker, but its color changes less.
 */
const [OTHER_MIX, OTHER_LIGHT] = [0.08, 0.5];

/** One for each color of paper. */
export async function papersIn(
  photo: Sharp,
  papers: readonly string[],
): Promise<ReadonlyMap<string, PaperMap>> {
  // Without the grain of the photo
  const { data, info } = await photo.removeAlpha().blur(0.8).raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const known = [...new Set(papers)].map((paper) => ({
    paper,
    hue: hueOf(...channelsOf(paper)).hue,
    mix: mixOf(...channelsOf(paper)),
    amounts: new Float32Array(width * height),
    likeness: new Float32Array(width * height),
  }));
  for (let i = 0; i < width * height; i++) {
    const color = [data[3 * i] ?? 0, data[3 * i + 1] ?? 0, data[3 * i + 2] ?? 0] as const;
    const { hue, strength } = hueOf(...color);
    if (strength <= GRAY) continue;
    const mix = mixOf(...color);
    const likeness = known.map((one) => Math.exp(-apartOf(mix, one.mix)));
    const most = Math.max(...likeness, Number.MIN_VALUE);
    known.forEach((one, k) => {
      const apart = Math.abs(((hue - one.hue + 540) % 360) - 180);
      const isSame = Math.min(1, Math.max(0, (OTHER_HUE - apart) / (OTHER_HUE - SAME_HUE)));
      one.amounts[i] = isSame * (strength - GRAY);
      one.likeness[i] = (likeness[k] ?? 0) / most;
    });
  }
  return new Map(known.map(({ paper, amounts, likeness }) => [paper, { width, height, amounts, likeness }]));
}

type Mix = readonly [red: number, green: number, blue: number, light: number];

function mixOf(red: number, green: number, blue: number): Mix {
  const length = Math.hypot(red, green, blue) || 1;
  return [red / length, green / length, blue / length, Math.log(length)];
}

const apartOf = (one: Mix, other: Mix): number =>
  (Math.hypot(one[0] - other[0], one[1] - other[1], one[2] - other[2]) / OTHER_MIX) ** 2 / 2 +
  ((one[3] - other[3]) / OTHER_LIGHT) ** 2 / 2;

const channelsOf = (color: string): [number, number, number] => [
  Number.parseInt(color.slice(1, 3), 16),
  Number.parseInt(color.slice(3, 5), 16),
  Number.parseInt(color.slice(5, 7), 16),
];

/** In degrees, and from 0 for gray to 255. */
function hueOf(
  red: number,
  green: number,
  blue: number,
): { readonly hue: number; readonly strength: number } {
  const largest = Math.max(red, green, blue);
  const strength = largest - Math.min(red, green, blue);
  if (strength === 0) return { hue: 0, strength };
  const sixth =
    largest === red
      ? (green - blue) / strength
      : largest === green
        ? 2 + (blue - red) / strength
        : 4 + (red - green) / strength;
  return { hue: (60 * sixth + 360) % 360, strength };
}

/** Between px, too. Nothing outside of the photo is paper. */
function valueAt({ width, height }: PaperMap, values: Float32Array, { x, y }: Place): number {
  // The middle of the first px is at 0.5.
  const [across, below] = [x - 0.5, y - 0.5];
  const [left, top] = [Math.floor(across), Math.floor(below)];
  if (left < 0 || top < 0 || left >= width - 1 || top >= height - 1) return 0;
  const [right, down] = [across - left, below - top];
  const at = (column: number, row: number) => values[row * width + column] ?? 0;
  return (
    (at(left, top) * (1 - right) + at(left + 1, top) * right) * (1 - down) +
    (at(left, top + 1) * (1 - right) + at(left + 1, top + 1) * right) * down
  );
}

/**
 * px in the photo, across and down: places that someone reads by eye are off by some px, and strips can be so close to each other
 * that the next one is nearer than the right one. So all of these are tried, and the best one is taken.
 */
const SHIFTS = [0, -9, 9, -18, 18, -27, 27];
/** px in the photo: how far from where they should be edges are looked for, less each time, because it fits better each time. */
const FIRST_REACHES = [16, 14, 12, 10, 8, 6];
const LAST_REACHES = [12, 10, 8, 6, 6, 5, 5, 4, 4, 4, 4];
/** For the first tries, this many lines are enough. */
const FIRST_LINES = 300;
/** px */
const NEAR = 60;
/** px in the photo. Nearer than this, an edge is where it should be. */
const FITS = 3;

/** px in the photo, at each side of an edge. A strip is wider than that, and the next one farther away. */
const SIDE = 4;
/** px of the design between two places where the edge of a strip is looked for. */
const STEP = 3;
/** How much more paper there has to be on one side of an edge than on the other. */
const CLEAR = 0.45;
/** Of 1. A strip that leads almost straight down in the photo shows its edge, but no side of it. */
const VISIBLE_SIDE = 0.35;

interface Edge {
  readonly place: Place;
  readonly across: number;
  readonly down: number;
  /** px that it is away from where the design has it. */
  readonly off: number;
  /** From 0 to 1. */
  readonly clear: number;
}

export interface Fit {
  readonly matrix: Homography;
  /** px in the photo, from the smallest one: how far away from the drawing the edges of the paper are. */
  readonly offs: readonly number[];
  /** Of all places where there should be an edge, how many have one, from 0 to 1. */
  readonly found: number;
}

/**
 * Moves a homography that is only roughly right until the lines of the design lie on the upper edges of the paper.
 *
 * At many places of each line, it looks for that edge at a right angle to the line, takes the homography that brings all places
 * as close to theirs as possible, and starts again. The upper edge is where the color of the strip begins on the side to which
 * the paper goes down. At the lower one it ends there.
 */
export function fitted(rough: Homography, all: readonly Line[], papers: ReadonlyMap<string, PaperMap>): Fit {
  const lines = all.filter((line) => canBeSeen(line, rough, defined([...papers.values()][0], 'paper')));
  // Not simply every fourth, for example: in a regular pattern, those can all lead the same way.
  const every = Math.max(1, Math.round(lines.length / FIRST_LINES));
  const some = lines.filter((_, i) => i % every === Math.floor(i / every) % every);
  let best: { readonly matrix: Homography; readonly score: number } | null = null;
  for (const across of SHIFTS) {
    for (const down of SHIFTS) {
      const matrix = closer(movedBy(rough, across, down), some, papers, FIRST_REACHES);
      if (!matrix) continue;
      const { edges, looked } = edgesNear(matrix, some, papers, FITS);
      const score = edges.reduce((sum, { clear }) => sum + clear, 0) / looked;
      if (!best || score > best.score) best = { matrix, score };
    }
  }
  const matrix = best && closer(best.matrix, lines, papers, LAST_REACHES);
  if (!matrix) throw new Error('The lines of the design are nowhere near the strips. Are the places right?');
  const { edges, looked } = edgesNear(matrix, lines, papers, 12);
  const offs = edges.map(({ off }) => Math.abs(off)).sort((one, other) => one - other);
  return { matrix, offs, found: edges.length / looked };
}

/** Also if it is only near the photo, because the homography isn't exact yet. */
function canBeSeen({ from, to }: Line, matrix: Homography, { width, height }: PaperMap): boolean {
  return [from, to].some((place) => {
    if (depthAt(matrix, place) <= 0) return false;
    const { x, y } = seen(matrix, place);
    return x > -NEAR && y > -NEAR && x < width + NEAR && y < height + NEAR;
  });
}

/** Everything is seen some px farther to the right and farther down. */
const movedBy = ([a, b, c, d, e, f, g, h, i]: Homography, across: number, down: number): Homography => [
  ...([a + across * g, b + across * h, c + across * i] as const),
  ...([d + down * g, e + down * h, f + down * i] as const),
  ...([g, h, i] as const),
];

/** null if there are hardly any strips, or if they don't say enough. */
function closer(
  start: Homography,
  lines: readonly Line[],
  papers: ReadonlyMap<string, PaperMap>,
  reaches: readonly number[],
): Homography | null {
  let matrix = start;
  for (const reach of reaches) {
    const { edges } = edgesNear(matrix, lines, papers, reach);
    if (edges.length < 50) return null;
    const better = homographyFrom(sightingsOf(edges, matrix), matrix);
    if (!better) return null;
    matrix = better;
  }
  return matrix;
}

/** Edges that are far off count less, or not at all: they are probably those of other strips. */
function sightingsOf(edges: readonly Edge[], matrix: Homography): readonly Sighting[] {
  const spread = Math.max(0.5, 1.5 * medianOf(edges.map(({ off }) => Math.abs(off))));
  return edges.map(({ place, across, down, off, clear }) => {
    const { x, y } = seen(matrix, place);
    const weight = clear * Math.max(0, 1 - (off / (3 * spread)) ** 2) ** 2;
    return { place, across, down, distance: across * x + down * y + off, weight };
  });
}

const medianOf = (values: readonly number[]): number =>
  defined(values.toSorted((one, other) => one - other)[Math.floor(values.length / 2)], 'value');

function edgesNear(
  matrix: Homography,
  lines: readonly Line[],
  papers: ReadonlyMap<string, PaperMap>,
  reach: number,
): { readonly edges: readonly Edge[]; readonly looked: number } {
  const { width, height } = defined([...papers.values()][0], 'paper');
  const down = downwards(matrix, { x: width / 2, y: height / 2 });
  const isInPhoto = ({ x, y }: Place) => x > reach && y > reach && x < width - reach && y < height - reach;
  const edges: Edge[] = [];
  let looked = 0;
  for (const { from, to, paper } of lines) {
    if (depthAt(matrix, from) <= 0 || depthAt(matrix, to) <= 0) continue;
    const [start, end] = [seen(matrix, from), seen(matrix, to)];
    if (!isInPhoto(start) && !isInPhoto(end)) continue;
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    const normal = { x: (start.y - end.y) / length, y: (end.x - start.x) / length };
    const map = defined(papers.get(paper), 'paper');
    const count = Math.floor(Math.hypot(to.x - from.x, to.y - from.y) / STEP);
    // Not at its ends, where other strips are.
    for (let i = 1; i < count; i++) {
      const place = { x: from.x + ((to.x - from.x) * i) / count, y: from.y + ((to.y - from.y) * i) / count };
      const middle = seen(matrix, place);
      if (!isInPhoto(middle)) continue;
      const side = normal.x * down(middle).x + normal.y * down(middle).y;
      if (Math.abs(side) < VISIBLE_SIDE) continue;
      looked++;
      const across = normal.x * Math.sign(side);
      const below = normal.y * Math.sign(side);
      const along = (values: Float32Array) => (away: number) =>
        valueAt(map, values, { x: middle.x + away * across, y: middle.y + away * below });
      const edge = edgeIn(along(map.amounts), along(map.likeness), reach);
      if (edge) edges.push({ place, across, down: below, ...edge });
    }
  }
  return { edges, looked };
}

/** The clearest place where paper begins, and the nearer one of two that are equally clear. */
function edgeIn(
  amountAt: (away: number) => number,
  likenessAt: (away: number) => number,
  reach: number,
): Pick<Edge, 'off' | 'clear'> | null {
  const values = (at: (away: number) => number) =>
    Array.from({ length: 2 * (reach + SIDE) + 1 }, (_, i) => at(i - reach - SIDE));
  const [amounts, likeness] = [values(amountAt), values(likenessAt)];
  // Compared with the strip itself, because one in the shade is less colorful.
  const most = Math.max(COLORED, ...amounts);
  const clearAt = (off: number): number => {
    let [more, like] = [0, 0];
    for (let i = 1; i <= SIDE; i++) {
      more += (amounts[off + reach + SIDE + i] ?? 0) - (amounts[off + reach + SIDE - i] ?? 0);
      like += likeness[off + reach + SIDE + i] ?? 0;
    }
    return ((more / SIDE) * (like / SIDE)) / most;
  };
  let best = { off: 0, score: Number.NEGATIVE_INFINITY };
  for (let off = -reach; off <= reach; off++) {
    const score = clearAt(off) - (0.3 * Math.abs(off)) / reach;
    if (score > best.score) best = { off, score };
  }
  const { off } = best;
  const clear = clearAt(off);
  if (clear < CLEAR) return null;
  // More exactly than a px: where the strip is half as colorful as it gets.
  const amount = (away: number): number => amounts[away + reach + SIDE] ?? 0;
  const half = Math.max(...Array.from({ length: SIDE + 1 }, (_, i) => amount(off + i))) / 2;
  const before =
    [off - 1, off, off - 2, off + 1].find((i) => amount(i) < half && amount(i + 1) >= half) ?? off;
  const more = (half - amount(before)) / (amount(before + 1) - amount(before));
  return { off: before + (more >= 0 && more <= 1 ? more : 0), clear };
}
