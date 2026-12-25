import { defined, type Radians, strandIndex } from '../brand.ts';
import { round6, TOLERANCE } from '../geometry/numeric.ts';
import {
  type Affine,
  apply,
  compose,
  type Point,
  rotation,
  scaling,
  translation,
} from '../geometry/space.ts';
import {
  add,
  alongEdge,
  cross,
  direction,
  type Line,
  norm,
  samePlace,
  scale,
  subtract,
} from '../geometry/vector.ts';
import { edgeLengthOf, shapeEdges } from '../model/shape.ts';
import type { SpecEnd, StrandSpec, TemplateSymmetry, TileShape } from '../model/tile.ts';
import { AT_EDGE, finishStrands, type PathEnd, type Strand, type StrandPath } from './strand.ts';

/** Puts strands on the edges of a tile and works out their angles and crossings. */
export function placeStrands(shape: TileShape, specs: readonly StrandSpec[]): readonly Strand[] {
  const lines = shapeEdges(shape);
  const end = ({ edge, proportion, angle }: SpecEnd): PathEnd => {
    const line = defined(lines[edge], 'edge');
    const heading = angle === undefined ? {} : { heading: turnedBy(angle, direction(line)) };
    return { line: edge, proportion, point: alongEdge(line, proportion), ...heading };
  };
  const paths = specs.map((spec, i): StrandPath => {
    const start = end(spec.start);
    const finish = end(spec.end);
    const {
      corners,
      fromStart = {},
      fromEnd = {},
    } = spec.path.kind === 'absolute'
      ? { corners: spec.path.points }
      : cornersFromEdges(spec.path.points.map(rounded), spec.path.symmetry, {
          startLine: defined(lines[start.line], 'start edge'),
          endLine: defined(lines[finish.line], 'end edge'),
          from: start.point,
          to: finish.point,
        });
    return {
      start: { ...start, ...fromStart },
      end: { ...finish, ...fromEnd },
      corners: corners.map(rounded),
      source: strandIndex(i),
      ...(spec.template === undefined ? {} : { template: spec.template }),
    };
  });
  return finishStrands(paths, lines);
}

const turnedBy = (angle: Radians, heading: Point<'tile'>): Point<'tile'> =>
  apply(rotation<'tile'>(angle), heading);

const rounded = <P extends Point<'edge'> | Point<'tile'>>({ x, y }: P) => ({ x: round6(x), y: round6(y) });

/** The frame of a strand that starts at `origin` on `line`. `unit` is the length in px that counts as 1. */
export function edgeFrame(
  line: Line<'tile'>,
  origin: Point<'tile'>,
  unit: number = edgeLengthOf(line),
): Affine<'edge', 'tile'> {
  const along = direction(line);
  const turned = compose(rotation<'tile'>(Math.atan2(along.y, along.x)), scaling<'edge', 'tile'>(unit));
  return compose(translation<'tile'>(origin.x, origin.y), turned);
}

interface Ends {
  readonly startLine: Line<'tile'>;
  readonly endLine: Line<'tile'>;
  readonly from: Point<'tile'>;
  readonly to: Point<'tile'>;
}

interface Course {
  readonly corners: readonly Point<'tile'>[];
  /** Only if the strand bends right at this end. */
  readonly fromStart?: Pick<PathEnd, 'heading'>;
  readonly fromEnd?: Pick<PathEnd, 'heading'>;
}

function cornersFromEdges(
  points: readonly Point<'edge'>[],
  symmetry: TemplateSymmetry,
  { startLine, endLine, from, to }: Ends,
): Course {
  const outward = edgeFrame(startLine, from);
  const first = points.map((p) => apply(outward, p));
  if (symmetry === 'none') return { corners: first };

  // The mirrored half is as large as the first one, even if it starts on an edge of another length.
  const inward = edgeFrame(endLine, to, edgeLengthOf(startLine));
  const second = points.map((p) => apply(inward, { x: -p.x, y: p.y }));
  if (symmetry === 'mirrorTruncate' || points.length === 0) {
    return { corners: [...first, ...second.toReversed()] };
  }

  // The last control point only gives a direction: both halves go on until they meet.
  const meeting = whereRaysMeet(lastPiece([from, ...first]), lastPiece([to, ...second]));
  const [ahead, back, ...more] = [...first, ...second];
  if (meeting && ahead && back && more.length === 0) {
    // With a single control point, each half goes straight on, and one can lead to where the other starts.
    const [fromStart, fromEnd] = [{ heading: subtract(ahead, from) }, { heading: subtract(back, to) }];
    if (samePlace(meeting, from, AT_EDGE)) return { corners: [], fromStart };
    if (samePlace(meeting, to, AT_EDGE)) return { corners: [], fromEnd };
  }
  return {
    corners: [...first.slice(0, -1), ...(meeting ? [meeting] : []), ...second.slice(0, -1).toReversed()],
  };
}

const lastPiece = (points: readonly Point<'tile'>[]): Line<'tile'> => [
  defined(points.at(-2), 'point'),
  defined(points.at(-1), 'point'),
];

/**
 * Below this, the sine of the angle between two rays counts as 0. Control points are rounded to 6 decimals of
 * an edge length, so rays that are meant to be parallel can be this far off if they are only a pixel long.
 */
const PARALLEL = 1e-4;

/** null if both rays lie on one line or never meet. The strand then runs straight on without a corner. */
function whereRaysMeet(first: Line<'tile'>, second: Line<'tile'>): Point<'tile'> | null {
  const [a, b] = first;
  const [c, d] = second;
  const offLine = (p: Point<'tile'>) => Math.abs(cross(subtract(p, a), subtract(c, a)));
  if (offLine(b) < TOLERANCE.collinear && offLine(d) < TOLERANCE.collinear) return null;
  const [ahead, back] = [direction(first), direction(second)];
  const area = cross(ahead, back);
  // Written so that a ray of length 0 counts as parallel too.
  if (!(Math.abs(area) > PARALLEL * norm(ahead) * norm(back))) return null;
  return add(a, scale(ahead, cross(subtract(c, a), back) / area));
}
