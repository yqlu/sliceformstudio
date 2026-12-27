// Commands do the same with exact positions as with measured ones.
import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { type Result, radians, tileDefId } from '../../src/core/brand.ts';
import { measuredGroup } from '../../src/core/commands/changeGroup.ts';
import type { Command, CommandError } from '../../src/core/commands/command.ts';
import { exactLength, UNIT } from '../../src/core/exact/length.ts';
import { type ExactLength, type PiFraction, piFraction } from '../../src/core/exact/ring.ts';
import { apply } from '../../src/core/geometry/space.ts';
import { distance } from '../../src/core/geometry/vector.ts';
import { type Design, EMPTY_DESIGN, type Join } from '../../src/core/model/design.ts';
import { allTiles, edgeKey, indexDesign } from '../../src/core/model/designIndex.ts';
import type { KnownShape } from '../../src/core/model/exactShape.ts';
import { shapeVertices } from '../../src/core/model/shape.ts';
import type { TileDef } from '../../src/core/model/tile.ts';
import { gapOf, run } from '../support/commands.ts';
import { expectNear, idSource, openExact } from '../support/compare.ts';
import { type Choice, choice, commandFrom } from '../support/randomCommands.ts';

const PHI = exactLength(0, [{ coeff: 1, angle: piFraction(1, 5) }]);
const RIGHT = piFraction(1, 2);
const quadrilateral = (angles: readonly PiFraction[], lengths: readonly ExactLength[]): KnownShape => ({
  kind: 'exact',
  angles,
  lengths,
});
const rectangle = (length: ExactLength, other = UNIT) =>
  quadrilateral([RIGHT, RIGHT, RIGHT, RIGHT], [length, other, length, other]);
const rhomb = (degrees: number) =>
  quadrilateral(
    [degrees, 180 - degrees, degrees, 180 - degrees].map((angle) => piFraction(angle, 180)),
    [UNIT, UNIT, UNIT, UNIT],
  );
const regular = (sides: number): KnownShape => ({ kind: 'regular', sides });
const paletteOf = (...shapes: readonly KnownShape[]): Design => ({
  ...EMPTY_DESIGN,
  palette: shapes.map(
    (shape, i): TileDef => ({
      id: tileDefId(`def${i}`),
      shape,
      motif: { kind: 'none' },
      ...(i % 2 === 0 ? {} : { turn: radians(i) }),
    }),
  ),
});

const STARTS: readonly Design[] = [
  paletteOf(...[3, 4, 6, 12].map(regular)),
  // Kites, darts and what fits next to them.
  paletteOf(
    quadrilateral(
      [2, 2, 4, 2].map((num) => piFraction(num, 5)),
      [PHI, UNIT, UNIT, PHI],
    ),
    quadrilateral(
      [6, 1, 2, 1].map((num) => piFraction(num, 5)),
      [UNIT, PHI, PHI, UNIT],
    ),
    regular(5),
    rectangle(PHI),
  ),
  // Sides that differ by less than a pixel can be joined, but not exactly.
  paletteOf(
    regular(4),
    rectangle(exactLength(101, [], 100)),
    rectangle(PHI),
    rectangle(exactLength(81, [], 50), exactLength(1019, [], 1000)),
  ),
  // Edges can come to lie within a pixel of each other, but not in the same place.
  paletteOf(rhomb(59), rhomb(60), rhomb(61), regular(6)),
  // No ring is large enough for all three.
  paletteOf(regular(11), regular(13), regular(4)),
  ...['starter/6434', 'gallery/rampart', 'old/decagons_infer_v02', 'gallery/foliage_colored'].map(openExact),
];

/** The same design with nothing exact in it. */
function measured(design: Design): Design {
  const index = indexDesign(design);
  return {
    ...design,
    palette: design.palette.map((def) => ({
      ...def,
      shape: { kind: 'measured', vertices: shapeVertices(def.shape) },
    })),
    groups: design.groups.map(({ id }) => measuredGroup(index, id)),
  };
}

type Outcome = Result<Design, CommandError>;

/** Joins by name, with their edges in a fixed order. */
const joinsOf = (design: Design): ReadonlyMap<string, Join> =>
  new Map(
    design.groups
      .flatMap(({ id }) => indexDesign(design).joins(id))
      .map((join) => [[edgeKey(join.a), edgeKey(join.b)].sort().join(' '), join]),
  );

/** The joins that only one of the two designs has now. If only one was changed at all, that is the join asked for. */
function onlyInOne(command: Command, exact: Outcome, other: Outcome): readonly Join[] {
  if (exact.ok && other.ok) {
    const [joins, others] = [joinsOf(exact.value), joinsOf(other.value)];
    return [...joins, ...others].flatMap(([name, join]) =>
      joins.has(name) && others.has(name) ? [] : [join],
    );
  }
  const isAsked = exact.ok !== other.ok && command.kind === 'joinEdges' && 'tile' in command.moving;
  return isAsked ? [{ a: command.fixed, b: command.moving }] : [];
}

/** px. Corners in the tile frame have 6 decimals, and each join adds to their errors. */
const ROUNDING = 1e-3;

/**
 * Edges count as touching if their ends are less than 1 px apart along both axes of the group. So if they are between
 * 1 and √2 px apart, it depends on how the axes lie, and those of an exact group lie in another way.
 */
function dependsOnAxes(design: Design, join: Join): boolean {
  const apart = gapOf(indexDesign(design), join);
  return 1 - ROUNDING < apart && apart < Math.SQRT2 + ROUNDING;
}

/** Everything but the shapes, and how the design writes down places and joins. */
function visible({ palette, groups, ...rest }: Design) {
  return {
    ...rest,
    palette: palette.map(({ shape: _, ...def }) => def),
    groups: groups.map(({ id, tiles }) => ({
      id,
      tiles: tiles.map(({ id: tile, def }) => ({ tile, def })),
    })),
  };
}

function expectSamePlaces(exact: Design, other: Design, where: string): void {
  const [index, otherIndex] = [indexDesign(exact), indexDesign(other)];
  for (const tile of allTiles(index)) {
    const [place, wanted] = [index.toCanvas(tile), otherIndex.toCanvas(otherIndex.tile(tile.id))];
    for (const vertex of shapeVertices(tile.def.shape)) {
      expectNear(distance(apply(place, vertex), apply(wanted, vertex)), 0, ROUNDING, `${where}, ${tile.id}`);
    }
  }
}

/** What became of the group that a join was made in. */
function describeResult(before: Design, command: Command, after: Design): string {
  if (command.kind !== 'joinEdges') return command.kind;
  const { fixed, moving } = command;
  const [was, is] = [before, after].map((design) => indexDesign(design).tile(fixed.tile).group);
  const within = 'tile' in moving && was?.tiles.some(({ id }) => id === moving.tile) ? ' within' : '';
  return `joined${within}: ${was?.kind} to ${is?.kind}`;
}

/** Overlaps are only looked for between exact groups, so that is the one refusal that differs on purpose. */
const anyJoin = (command: Command): Command =>
  command.kind === 'joinEdges' ? { ...command, mayOverlap: true } : command;

/** Mostly joins, so that groups get large. */
const step = fc.oneof(
  { arbitrary: choice, weight: 1 },
  { arbitrary: choice.map((next): Choice => ({ ...next, kind: 'linkEdges' })), weight: 1 },
  { arbitrary: choice.map((next): Choice => ({ ...next, kind: 'joinEdges' })), weight: 2 },
);

test('any commands give the same groups, joins and refusals', async () => {
  const done = new Map<string, number>();
  await fc.assert(
    fc.property(
      fc.constantFrom(...STARTS),
      fc.array(step, { maxLength: 40, size: 'max' }),
      (start, choices) => {
        const [newId, otherId] = [idSource('new'), idSource('new')];
        let [exact, other] = [start, measured(start)];
        for (const [i, next] of choices.entries()) {
          const command = anyJoin(commandFrom(exact, next));
          const result = run(exact, command, newId);
          const wanted = run(other, anyJoin(commandFrom(other, next)), otherId);
          const where = `command ${i}, ${command.kind}`;
          const different = onlyInOne(command, result, wanted);
          // After this the two are different designs.
          if (different.some((join) => dependsOnAxes(result.ok ? result.value : exact, join))) return;
          expect(different, where).toEqual([]);
          if (!result.ok || !wanted.ok) {
            expect(result, where).toEqual(wanted);
            continue;
          }
          expect(visible(result.value), where).toEqual(visible(wanted.value));
          expectSamePlaces(result.value, wanted.value, where);
          const what = describeResult(exact, command, result.value);
          done.set(what, (done.get(what) ?? 0) + 1);
          [exact, other] = [result.value, wanted.value];
        }
      },
    ),
    { seed: 7, numRuns: 500, endOnFailure: true },
  );
  for (const what of [
    'joined: exact to exact',
    'joined: exact to measured',
    'joined: measured to measured',
    'linkEdges',
    'copyGroup',
    'breakEdge',
  ]) {
    expect(done.get(what) ?? 0, what).toBeGreaterThan(20);
  }
});
