// Large tilings, worked out in floating point without the core, and a way to build them like a user does.
import { defined, edgeIndex, type TileId, tileDefId } from '../../src/core/brand.ts';
import { execute } from '../../src/core/commands/execute.ts';
import { exactLength, lengthValue, UNIT } from '../../src/core/exact/length.ts';
import { type ExactLength, type PiFraction, piFraction } from '../../src/core/exact/ring.ts';
import { roundTo, sortedBy } from '../../src/core/geometry/numeric.ts';
import { translation } from '../../src/core/geometry/space.ts';
import { type Design, type EdgeRef, EMPTY_DESIGN } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import type { KnownShape } from '../../src/core/model/exactShape.ts';
import { centered, walkPolygon } from '../../src/core/model/shape.ts';
import type { MeasuredShape, TileShape } from '../../src/core/model/tile.ts';
import { idSource } from './compare.ts';
import type { XY } from './recordings.ts';

interface DrawnTile {
  /** Place in the list of shapes. */
  readonly shape: number;
  /** In edge units, starting with vertex 0 of the shape. */
  readonly corners: readonly XY[];
}
export interface Tiling {
  readonly shapes: readonly KnownShape[];
  readonly tiles: readonly DrawnTile[];
}

const PHI = exactLength(0, [{ coeff: 1, angle: piFraction(1, 5) }]);
const quadrilateral = (angles: readonly PiFraction[], lengths: readonly ExactLength[]): KnownShape => ({
  kind: 'exact',
  angles,
  lengths,
});

const plus = ([x, y]: XY, [u, v]: XY): XY => [x + u, y + v];
const times = ([x, y]: XY, k: number): XY => [x * k, y * k];
const towards = (from: XY, to: XY, part: number): XY => plus(times(from, 1 - part), times(to, part));
/** x points right and y down. */
const heading = (halfTurns: number): XY => [Math.cos(Math.PI * halfTurns), Math.sin(Math.PI * halfTurns)];
const middleOf = (corners: readonly XY[]): XY => times(corners.reduce(plus), 1 / corners.length);
const range = (count: number, from = 0) => Array.from({ length: count }, (_, i) => from + i);

/** A regular polygon with sides of 1, with its first corner in the direction `turn` from the middle. */
const regular = (sides: number, middle: XY, turn: number): readonly XY[] =>
  range(sides).map((i) =>
    plus(middle, times(heading(turn + (2 * i) / sides), 1 / (2 * Math.sin(Math.PI / sides)))),
  );

/** Squares and octagons. */
export function octagons(count: number): Tiling {
  const step = 1 + Math.SQRT2;
  const rows = range(2 * Math.ceil(Math.sqrt(count)) + 1, -Math.ceil(Math.sqrt(count)));
  const tiles = rows.flatMap((row) =>
    rows.flatMap((column): readonly DrawnTile[] => [
      { shape: 0, corners: regular(8, times([column, row], step), 1 / 8) },
      { shape: 1, corners: regular(4, times([column + 0.5, row + 0.5], step), 0) },
    ]),
  );
  const shapes = [8, 4].map((sides): KnownShape => ({ kind: 'regular', sides }));
  return { shapes, tiles: nearest(tiles, count) };
}

/**
 * De Bruijn's rhombs: `families` sets of parallel lines, turned by equal angles, that cross each other everywhere. Each
 * crossing stands for a rhomb with one side for either line. With 5 families these are Penrose's, and with any other
 * number the angles are multiples of 180 degrees over that number. The tiling never repeats.
 */
export function rhombs(families: number, count: number): Tiling {
  const directions = range(families).map((j) => heading((families % 2 === 0 ? j : 2 * j) / families));
  // Shifts that let no three lines cross in one point.
  const shifts = directions.map((_, j) => ((j + 1) * Math.SQRT2 * 0.37) % 1);
  const lines = Math.ceil(Math.sqrt(count) / families) + 2;
  const tiles = directions.flatMap((first, i) =>
    directions.slice(i + 1).flatMap((second, k) => {
      const j = i + 1 + k;
      const across = first[0] * second[1] - first[1] * second[0];
      return range(2 * lines + 1, -lines).flatMap((a) =>
        range(2 * lines + 1, -lines).map((b): DrawnTile => {
          const [p, q] = [a + defined(shifts[i], 'shift'), b + defined(shifts[j], 'shift')];
          const crossing: XY = [
            (p * second[1] - q * first[1]) / across,
            (q * first[0] - p * second[0]) / across,
          ];
          // Between which lines of every family the crossing lies.
          const corner = directions
            .map((direction, f) => {
              const along = crossing[0] * direction[0] + crossing[1] * direction[1];
              const between = f === i ? a : f === j ? b : Math.ceil(along - defined(shifts[f], 'shift'));
              return times(direction, between);
            })
            .reduce(plus);
          const [one, other] = across > 0 ? [first, second] : [second, first];
          const corners = [corner, plus(corner, one), plus(plus(corner, one), other), plus(corner, other)];
          const angle = Math.round((Math.acos(one[0] * other[0] + one[1] * other[1]) / Math.PI) * families);
          // The shapes start with their sharp corner.
          return angle * 2 <= families
            ? { shape: angle - 1, corners }
            : { shape: families - angle - 1, corners: [...corners.slice(1), corner] };
        }),
      );
    }),
  );
  const shapes = range(Math.floor(families / 2), 1).map((angle): KnownShape => {
    if (2 * angle === families) return { kind: 'regular', sides: 4 };
    const [sharp, blunt] = [piFraction(angle, families), piFraction(families - angle, families)];
    return quadrilateral([sharp, blunt, sharp, blunt], [UNIT, UNIT, UNIT, UNIT]);
  });
  return { shapes, tiles: nearest(tiles, count) };
}

/** Half a kite or half a dart, cut along the line from its second corner to its third. */
interface Half {
  readonly shape: 0 | 1;
  readonly corners: readonly [XY, XY, XY];
}

/** Penrose's kites and darts, with sides of 1 and φ. */
export function kitesAndDarts(count: number): Tiling {
  const phi = 2 * Math.cos(Math.PI / 5);
  // Five kites around a point. The halves lie alternately on either side of the line they are cut along.
  let halves: readonly Half[] = range(10).map((i) => {
    const [a, b] = [heading((2 * i - 1) / 10), heading((2 * i + 1) / 10)];
    return { shape: 0, corners: i % 2 === 0 ? [b, [0, 0], a] : [a, [0, 0], b] };
  });
  let size = 1 / phi;
  while (halves.length < 3 * count) {
    halves = halves.flatMap(({ shape, corners: [a, b, c] }): readonly Half[] => {
      if (shape === 1) {
        const p = towards(c, a, 1 / phi);
        return [
          { shape: 1, corners: [b, p, a] },
          { shape: 0, corners: [p, c, b] },
        ];
      }
      const [q, r] = [towards(a, b, 1 / phi), towards(b, c, 1 / phi)];
      return [
        { shape: 1, corners: [r, q, b] },
        { shape: 0, corners: [q, a, r] },
        { shape: 0, corners: [c, a, r] },
      ];
    });
    size /= phi;
  }
  const byCut = new Map<string, Half>();
  const tiles = halves.flatMap(({ shape, corners }): readonly DrawnTile[] => {
    const [a, b, c] = corners.map((corner) => times(corner, 1 / size));
    if (!a || !b || !c) return [];
    const key = `${shape} ${placeName(middleOf([b, c]))}`;
    const other = byCut.get(key);
    byCut.set(key, { shape, corners: [a, b, c] });
    if (!other) return [];
    const [across] = other.corners;
    const isLeft = (a[0] - b[0]) * (c[1] - b[1]) - (a[1] - b[1]) * (c[0] - b[0]) > 0;
    return [{ shape, corners: isLeft ? [b, a, c, across] : [b, across, c, a] }];
  });
  const fifths = (...nums: readonly number[]) => nums.map((num) => piFraction(num, 5));
  const shapes = [
    quadrilateral(fifths(2, 2, 4, 2), [PHI, UNIT, UNIT, PHI]),
    quadrilateral(fifths(6, 1, 2, 1), [UNIT, PHI, PHI, UNIT]),
  ];
  return { shapes, tiles: nearest(tiles, count) };
}

/** The two triangles of tilings with ten-fold symmetry: kites and darts, cut in halves. */
export function goldenTriangles(count: number): Tiling {
  const fifths = (...nums: readonly number[]) => nums.map((num) => piFraction(num, 5));
  const shapes: readonly KnownShape[] = [
    { kind: 'exact', angles: fifths(1, 2, 2), lengths: [PHI, UNIT, PHI] },
    { kind: 'exact', angles: fifths(3, 1, 1), lengths: [UNIT, PHI, UNIT] },
  ];
  const tiles = kitesAndDarts(Math.ceil(count / 2)).tiles.flatMap(({ shape, corners: [a, b, c, d] }) =>
    a && b && c && d
      ? [
          { shape, corners: [a, b, c] },
          { shape, corners: [a, c, d] },
        ]
      : [],
  );
  return { shapes, tiles };
}

/** Rectangles, cut in halves from corner to corner. They are 1 wide and `height` high. */
export function halfRectangles(height: ExactLength, diagonal: ExactLength, count: number): Tiling {
  const steep = Math.round((180 * Math.atan(lengthValue(height))) / Math.PI);
  const angles = [steep, 90, 90 - steep].map((degrees) => piFraction(degrees, 180));
  const rows = range(Math.ceil(Math.sqrt(count / 2)));
  const tiles = rows.flatMap((row) =>
    rows.flatMap((column): readonly DrawnTile[] => {
      const at = (x: number, y: number): XY => [column + x, (row + y) * lengthValue(height)];
      return [
        { shape: 0, corners: [at(0, 0), at(1, 0), at(1, 1)] },
        { shape: 0, corners: [at(1, 1), at(0, 1), at(0, 0)] },
      ];
    }),
  );
  return { shapes: [{ kind: 'exact', angles, lengths: [UNIT, height, diagonal] }], tiles };
}

/** A list that goes round, from another place on. */
const from = <T>(list: readonly T[], first: number): readonly T[] => [
  ...list.slice(first),
  ...list.slice(0, first),
];

/** The same tiling, with another side of every tile as the first one. */
export const beginningWith = ({ shapes, tiles }: Tiling, first: number): Tiling => ({
  shapes: shapes.map((shape) =>
    shape.kind === 'exact'
      ? { ...shape, angles: from(shape.angles, first), lengths: from(shape.lengths, first) }
      : shape,
  ),
  tiles: tiles.map((tile) => ({ ...tile, corners: from(tile.corners, first) })),
});

/**
 * The outline that comes out if someone types the sides of a tile with a few decimals, beginning with side `first`. The
 * last one then takes up what all others are off. The corners keep their numbers.
 */
export function typedShape(shape: TileShape, decimals: number, first = 0): MeasuredShape {
  if (shape.kind !== 'exact') throw new Error('Not exact');
  const corners = walkPolygon(
    from(shape.lengths, first).map((length) => roundTo(lengthValue(length), decimals)),
    from(shape.angles, first).map(({ num, den }) => (Math.PI * num) / den),
  ).slice(0, -1);
  return { kind: 'measured', vertices: centered(from(corners, corners.length - first)) };
}

/** Equal for places that only differ by rounding errors. The shift keeps symmetrical places away from the limits. */
const placeName = (place: XY): string => place.map((x) => Math.round((x + 0.0123) * 1000)).join();

const nearest = (tiles: readonly DrawnTile[], count: number): readonly DrawnTile[] =>
  sortedBy(tiles, ({ corners }) => Math.hypot(...middleOf(corners))).slice(0, count);

type DrawnEdge = readonly [tile: number, edge: number];
type DrawnJoin = readonly [DrawnEdge, DrawnEdge];

/** The pairs of edges that lie on each other. */
export function drawnJoins({ tiles }: Tiling): readonly DrawnJoin[] {
  const byPlace = new Map<string, DrawnEdge>();
  return tiles.flatMap(({ corners }, tile) =>
    corners.flatMap((corner, edge): readonly DrawnJoin[] => {
      const name = placeName(middleOf([corner, defined(corners[(edge + 1) % corners.length], 'corner')]));
      const other = byPlace.get(name);
      byPlace.set(name, [tile, edge]);
      return other ? [[other, [tile, edge]]] : [];
    }),
  );
}

/** Cuts a tiling along a grid of squares, `size` edges wide. Lists the tiles in each. */
export function pieces({ tiles }: Tiling, size: number): readonly (readonly number[])[] {
  const cells = new Map<string, number[]>();
  for (const [tile, { corners }] of tiles.entries()) {
    const cell = middleOf(corners)
      .map((x) => Math.floor(x / size))
      .join();
    cells.set(cell, [...(cells.get(cell) ?? []), tile]);
  }
  return [...cells.values()];
}

/** Which tile comes next, among those that touch the ones that are there already: the one with the lowest number. */
export type Order = (middle: XY) => number;
export const outwards: Order = (middle) => Math.hypot(...middle);
/** Once around the origin, so that the ends of a long chain have to meet. */
export const around: Order = ([x, y]) => Math.atan2(y, x);

/** Builds a tiling with the commands that a user gives: place a tile, and join edges one pair at a time. */
export class TilingBuilder {
  readonly #tiling: Tiling;
  readonly #joins: readonly DrawnJoin[];
  readonly #newId = idSource('new');
  readonly #copies = new Map<number, TileId>();
  #design: Design;

  /** `shapes` can take the place of those in the tiling, with the same corners and sides in the same order. */
  constructor(tiling: Tiling, shapes: readonly TileShape[] = tiling.shapes) {
    this.#tiling = tiling;
    this.#joins = drawnJoins(tiling);
    this.#design = {
      ...EMPTY_DESIGN,
      palette: shapes.map((shape, i) => ({ id: tileDefId(`shape${i}`), shape, motif: { kind: 'none' } })),
    };
  }

  get design(): Design {
    return this.#design;
  }
  /** The tile on the canvas that stands for one of the tiling. */
  tile(drawn: number): TileId {
    return defined(this.#copies.get(drawn), 'copy');
  }
  edge([tile, edge]: DrawnEdge): EdgeRef {
    return { tile: this.tile(tile), edge: edgeIndex(edge, this.#drawn(tile).corners.length) };
  }

  /** Adds these tiles, joined to each other but not to earlier ones. Makes several groups if they aren't connected. */
  addPiece(tiles: readonly number[], order: Order): void {
    // On an empty canvas, which is faster.
    const { groups } = this.#design;
    this.#design = { ...this.#design, groups: [] };
    this.#build(tiles, order);
    this.#design = { ...this.#design, groups: [...groups, ...this.#design.groups] };
  }

  #build(tiles: readonly number[], order: Order): void {
    const waiting = new Set(sortedBy(tiles, (tile) => order(middleOf(this.#drawn(tile).corners))));
    const joinsOf = this.#tiling.tiles.map((): DrawnJoin[] => []);
    for (const [a, b] of this.#joins) {
      joinsOf[a[0]]?.push([a, b]);
      joinsOf[b[0]]?.push([b, a]);
    }
    const placed = new Set<number>();
    for (;;) {
      let next: DrawnJoin | undefined;
      for (const tile of waiting) {
        next = joinsOf[tile]?.find(([, other]) => placed.has(other[0]));
        if (next) break;
      }
      const [first] = waiting;
      const tile = next ? next[0][0] : first;
      if (tile === undefined) return;
      if (next) this.#join(next[1], next[0]);
      else this.#place(tile);
      waiting.delete(tile);
      placed.add(tile);
    }
  }

  /** Joins groups to each other until all are one. */
  joinPieces(): void {
    for (const [a, b] of this.#joins) {
      const index = indexDesign(this.#design);
      if (index.tile(this.tile(a[0])).group.id === index.tile(this.tile(b[0])).group.id) continue;
      this.#run({ kind: 'joinEdges', fixed: this.edge(a), moving: this.edge(b), planar: true });
    }
  }

  #drawn(tile: number): DrawnTile {
    return defined(this.#tiling.tiles[tile], 'tile');
  }
  #def(tile: number) {
    return defined(this.#design.palette[this.#drawn(tile).shape], 'shape').id;
  }
  #place(tile: number): void {
    // Anywhere. Groups come from all over the canvas.
    this.#run({ kind: 'placeTile', def: this.#def(tile), at: translation(37 * tile, -11 * tile) });
    this.#copies.set(tile, defined(this.#design.groups.at(-1)?.tiles[0], 'tile').id);
  }
  #join(fixed: DrawnEdge, [tile, edge]: DrawnEdge): void {
    const moving = { def: this.#def(tile), edge: edgeIndex(edge, this.#drawn(tile).corners.length) };
    const onto = this.edge(fixed);
    this.#run({ kind: 'joinEdges', fixed: onto, moving, planar: true });
    const { group } = indexDesign(this.#design).tile(onto.tile);
    this.#copies.set(tile, defined(group.tiles.at(-1), 'tile').id);
  }
  #run(command: Parameters<typeof execute>[1]): void {
    const result = execute(this.#design, command, this.#newId);
    if (!result.ok) throw new Error(`${command.kind} was refused: ${result.error.kind}`);
    this.#design = result.value;
  }
}
