import { defined } from '../brand.ts';
import { round6 } from '../geometry/numeric.ts';
import { distanceToSegment } from '../geometry/segment.ts';
import type { Point } from '../geometry/space.ts';
import {
  alongEdge,
  cross,
  direction,
  dot,
  type Line,
  norm,
  samePlace,
  subtract,
} from '../geometry/vector.ts';
import {
  type PathEnd,
  type Strand,
  type StrandEnd,
  type StrandPart,
  type StrandPath,
  segmentsOf,
} from '../pattern/strand.ts';

interface Piece extends Pick<StrandPath, 'start' | 'corners' | 'end'> {
  /** Which stretch of the strand it is. Left out if that is all of it. */
  readonly part?: StrandPart;
}

/** The crop region as one tile sees it. */
export interface TileCrop {
  /** The sides of the hull, with the hull to the left as seen on the screen. The first one cuts at a corner. */
  readonly lines: readonly Line<'tile'>[];
  /** Number of the first crop line, for PathEnd. The tile's edges come before it. */
  readonly firstLine: number;
}

/**
 * px. A point this close to a crop line is on it and counts as inside. Strands often start, bend or run along
 * a crop line, because crop points are corners, midpoints and centres of tiles, and files are up to 0.0002 px
 * off.
 */
const ON_LINE = 0.01;

/** px inside a crop line, negative outside. */
function depthBehind(line: Line<'tile'>, point: Point<'tile'>): number {
  const along = direction(line);
  return cross(subtract(point, line[0]), along) / norm(along);
}

export const isInside = (lines: readonly Line<'tile'>[], point: Point<'tile'>): boolean =>
  lines.every((line) => depthBehind(line, point) >= -ON_LINE);

/**
 * The pieces of an uncropped strand that are inside the crop region, from its start to its end. A cut within
 * a pixel of the strand's own start or end leaves that end as it is, and a corner within a pixel of a cut is
 * left out. Pieces shorter than a pixel are dropped.
 */
export function cutStrand(strand: Strand, crop: TileCrop): readonly Piece[] {
  const runs: Part[][] = [];
  segmentsOf(strand.vertices).forEach((line, segment) => {
    const part = partInside(line, crop.lines);
    if (!part) return;
    const run = runs.at(-1);
    const goesOn = run?.at(-1)?.segment === segment - 1 && isInside(crop.lines, line[0]);
    if (run && goesOn) run.push({ ...part, segment });
    else runs.push([{ ...part, segment }]);
  });
  return runs.flatMap((run) => pieceOf(strand, run, crop) ?? []);
}

/** The part of a segment that is inside the region, as fractions of its length. */
interface Part {
  readonly segment: number;
  readonly from: number;
  readonly to: number;
}

function partInside([a, b]: Line<'tile'>, lines: readonly Line<'tile'>[]): Omit<Part, 'segment'> | null {
  let [from, to] = [0, 1];
  for (const line of lines) {
    const [start, end] = [depthBehind(line, a), depthBehind(line, b)];
    const runsAlong = Math.abs(start) <= ON_LINE && Math.abs(end) <= ON_LINE;
    if (runsAlong || (start >= 0 && end >= 0)) continue;
    if (start <= 0 && end <= 0) return null;
    const cut = start / (start - end);
    if (start < end) from = Math.max(from, cut);
    else to = Math.min(to, cut);
  }
  return from < to ? { from, to } : null;
}

/** Makes a piece of parts that follow on from each other. null if it is too short. */
function pieceOf({ vertices, ...own }: Strand, run: readonly Part[], crop: TileCrop): Piece | null {
  const [first, last] = [defined(run[0], 'part'), defined(run.at(-1), 'part')];
  const pointAt = (segment: number, t: number) =>
    alongEdge([defined(vertices[segment], 'vertex'), defined(vertices[segment + 1], 'vertex')], 1 - t);
  const [from, to] = [pointAt(first.segment, first.from), pointAt(last.segment, last.to)];

  const keepsStart = first.segment === 0 && samePlace(from, own.start.point);
  const keepsEnd = last.segment === vertices.length - 2 && samePlace(to, own.end.point);
  const start = keepsStart ? pathEnd(own.start) : cutAt(from, crop);
  const end = keepsEnd ? pathEnd(own.end) : cutAt(to, crop);

  const corners = vertices.slice(first.segment + 1, last.segment + 1);
  if (!keepsStart && corners[0] && samePlace(corners[0], from)) corners.shift();
  const lastCorner = corners.at(-1);
  if (!keepsEnd && lastCorner && samePlace(lastCorner, to)) corners.pop();

  if (keepsStart && keepsEnd) return { start, corners, end };
  if (corners.length === 0 && samePlace(from, to)) return null;
  const part: StrandPart = [
    keepsStart ? 0 : positionOn(vertices, first.segment, first.from),
    keepsEnd ? 1 : positionOn(vertices, last.segment, last.to),
  ];
  return { start, corners, end, part };
}

/** By length, from 0 at the start of a strand to 1 at its end. `t` is the position along one segment. */
function positionOn(vertices: Strand['vertices'], segment: number, t: number): number {
  const lengths = segmentsOf(vertices).map((line) => norm(direction(line)));
  const before = lengths.slice(0, segment).reduce(sum, 0);
  return round6((before + t * defined(lengths[segment], 'segment')) / lengths.reduce(sum, 0));
}

const sum = (a: number, b: number): number => a + b;

/** Strands that are cut at the same corner of the region get the same line, or they wouldn't cross there. */
function cutAt(point: Point<'tile'>, { lines, firstLine }: TileCrop): PathEnd {
  const distances = lines.map((line) => distanceToSegment(point, line));
  const least = Math.min(...distances);
  const i = distances.findIndex((distance) => distance <= least + ON_LINE);
  const line = defined(lines[i], 'crop line');
  const along = direction(line);
  const proportion = dot(subtract(point, line[0]), along) / dot(along, along);
  return { line: firstLine + i, proportion, point };
}

const pathEnd = ({ edge, proportion, point }: StrandEnd): PathEnd => ({
  line: defined(edge, 'edge: only uncropped strands can be cropped'),
  proportion,
  point,
});
