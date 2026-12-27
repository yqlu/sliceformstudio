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

/** How much each px of a photo looks like paper of one color: how colorful it is if it has its hue, and else 0. */
interface PaperMap {
  readonly width: number;
  readonly height: number;
  readonly amounts: Float32Array;
}

/** Degrees. Paper in the shade has another hue than in the light, but not by more than the first of these. */
const [SAME_HUE, OTHER_HUE] = [25, 45];
/**
 * From 0 to 255: how far apart the largest and the smallest of red, green and blue are in what is gray for people, and how much
 * more they are in the darkest paper.
 */
const [GRAY, COLORED] = [15, 20];

/** One for each color of paper. */
export async function papersIn(
  photo: Sharp,
  papers: readonly string[],
): Promise<ReadonlyMap<string, PaperMap>> {
  // Without the grain of the photo
  const { data, info } = await photo.removeAlpha().blur(0.8).raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  return new Map(
    [...new Set(papers)].map((paper) => {
      const { hue } = hueOf(...channelsOf(paper));
      const amounts = new Float32Array(width * height);
      for (let i = 0; i < amounts.length; i++) {
        const color = hueOf(data[3 * i] ?? 0, data[3 * i + 1] ?? 0, data[3 * i + 2] ?? 0);
        const apart = Math.abs(((color.hue - hue + 540) % 360) - 180);
        const isSame = Math.min(1, Math.max(0, (OTHER_HUE - apart) / (OTHER_HUE - SAME_HUE)));
        amounts[i] = isSame * Math.max(0, color.strength - GRAY);
      }
      return [paper, { width, height, amounts }];
    }),
  );
}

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
function amountAt({ width, height, amounts }: PaperMap, { x, y }: Place): number {
  // The middle of the first px is at 0.5.
  const [across, below] = [x - 0.5, y - 0.5];
  const [left, top] = [Math.floor(across), Math.floor(below)];
  if (left < 0 || top < 0 || left >= width - 1 || top >= height - 1) return 0;
  const [right, down] = [across - left, below - top];
  const at = (column: number, row: number) => amounts[row * width + column] ?? 0;
  return (
    (at(left, top) * (1 - right) + at(left + 1, top) * right) * (1 - down) +
    (at(left, top + 1) * (1 - right) + at(left + 1, top + 1) * right) * down
  );
}

/** px in the photo: how far from where they should be edges are looked for, less each time, because it fits better each time. */
const REACHES = [45, 35, 28, 22, 17, 13, 10, 8, 6, 6, 5, 5, 4, 4, 4, 4];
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
export function fitted(
  rough: Homography,
  lines: readonly Line[],
  papers: ReadonlyMap<string, PaperMap>,
): Fit {
  let matrix = rough;
  for (const reach of REACHES) {
    const { edges } = edgesNear(matrix, lines, papers, reach);
    if (edges.length < 50)
      throw new Error('The lines of the design are nowhere near the strips. Are the places right?');
    const spread = Math.max(0.5, 1.5 * medianOf(edges.map(({ off }) => Math.abs(off))));
    const last = matrix;
    const sightings = edges.map(({ place, across, down, off, clear }): Sighting => {
      const { x, y } = seen(last, place);
      // One that is far off is probably another strip.
      const weight = clear * Math.max(0, 1 - (off / (3 * spread)) ** 2) ** 2;
      return { place, across, down, distance: across * x + down * y + off, weight };
    });
    matrix = homographyFrom(sightings, last);
  }
  const { edges, looked } = edgesNear(matrix, lines, papers, 12);
  const offs = edges.map(({ off }) => Math.abs(off)).sort((one, other) => one - other);
  return { matrix, offs, found: edges.length / looked };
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
      const paperAt = (away: number) =>
        amountAt(map, { x: middle.x + away * across, y: middle.y + away * below });
      const edge = edgeIn(paperAt, reach);
      if (edge) edges.push({ place, across, down: below, ...edge });
    }
  }
  return { edges, looked };
}

/** The clearest place where paper begins, and the nearer one of two that are equally clear. */
function edgeIn(paperAt: (away: number) => number, reach: number): Pick<Edge, 'off' | 'clear'> | null {
  const amounts = Array.from({ length: 2 * (reach + SIDE) + 1 }, (_, i) => paperAt(i - reach - SIDE));
  // Compared with the strip itself, because one in the shade is less colorful.
  const most = Math.max(COLORED, ...amounts);
  const clearAt = (off: number): number => {
    let sum = 0;
    for (let i = 1; i <= SIDE; i++) {
      sum += (amounts[off + reach + SIDE + i] ?? 0) - (amounts[off + reach + SIDE - i] ?? 0);
    }
    return sum / SIDE / most;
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
