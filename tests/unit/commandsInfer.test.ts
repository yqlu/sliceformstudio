import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { colorGroupId, defined, degrees, edgeIndex, hexColor, type TileDefId } from '../../src/core/brand.ts';
import { unpairedTiles } from '../../src/core/commands/infer.ts';
import { contains } from '../../src/core/geometry/polygon.ts';
import { apply, identity, type Point } from '../../src/core/geometry/space.ts';
import { add, cross, distance, dot, subtract } from '../../src/core/geometry/vector.ts';
import { type Design, EMPTY_DESIGN } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeEdges, shapeVertices } from '../../src/core/model/shape.ts';
import type { CustomTemplate, Motif, StrandSpec } from '../../src/core/model/tile.ts';
import { generateStrands } from '../../src/core/pattern/generate.ts';
import { placeStrands } from '../../src/core/pattern/place.ts';
import { type Strand, strandLengths } from '../../src/core/pattern/strand.ts';
import { recolorStrips, strandsOf } from '../../src/core/trace/recolor.ts';
import type { Strip } from '../../src/core/trace/strip.ts';
import { traceGroup } from '../../src/core/trace/traceGroup.ts';
import { regularTileDef } from '../../src/core/typed/newTileDef.ts';
import { type EdgeAt, edgeAt, groupAt, mustRun, tileAt } from '../support/commands.ts';
import {
  expectLengths,
  expectNear,
  expectStrand,
  idSource,
  LENGTH_TOLERANCE,
  openText,
} from '../support/compare.ts';
import {
  corpusText,
  type RecordedStrand,
  type RecordedTrace,
  recordedScenario,
} from '../support/recordings.ts';
import { expectRecordedStrips, generatedStrands } from '../support/trace.ts';

type Action =
  | { readonly do: 'setMotif'; readonly polygonID: number; readonly motif: 'Infer' }
  | {
      readonly do: 'setMotif';
      readonly polygonID: number;
      readonly motif: 'Star';
      readonly param1: number;
      readonly param2: number;
    }
  | { readonly do: 'infer' | 'trace' | 'tileView' };
interface Placed {
  readonly group: number;
  readonly tile: number;
  readonly strands: readonly RecordedStrand[];
}
interface Step {
  readonly actions: readonly Action[];
  readonly placed?: readonly Placed[];
  readonly traced?: RecordedTrace;
}
interface Result extends Step {
  readonly placed: readonly Placed[];
  readonly logged: readonly string[];
}
interface Once extends Result {
  readonly input: string;
}
const recorded = recordedScenario<{
  journalFigure6: {
    readonly input: string;
    readonly steps: readonly Step[];
    readonly save: {
      readonly savedText: string;
      readonly reload: { readonly traced: RecordedTrace };
      readonly thenInfer: Step;
    };
    readonly changeNeighbours: { readonly steps: readonly Step[] };
    readonly flatterStars: Result;
  };
  unevenEdges: Once;
  offCentre: Once;
  perpendicular: Once;
  oneJoinedEdge: Once;
  touchingTiles: { readonly input: string; readonly steps: readonly Step[] };
}>('infer');

class Canvas {
  design: Design;
  readonly #defs: ReadonlyMap<number, TileDefId>;
  readonly #newId = idSource('new');
  /** As in the file, until a definition gets another motif. */
  readonly #strands: Map<TileDefId, readonly Strand[]>;

  constructor(text: string) {
    const { design, storedStrands } = openText(text);
    this.design = design;
    this.#strands = new Map(storedStrands);
    const { palette }: { palette: { polygonID: number }[] } = JSON.parse(text);
    this.#defs = new Map(
      palette.map(({ polygonID }, i) => [polygonID, defined(this.design.palette[i], 'definition').id]),
    );
  }

  play({ actions, placed, traced }: Step): this {
    for (const action of actions) {
      if (action.do === 'infer') this.design = mustRun(this.design, { kind: 'inferMotifs' }, this.#newId);
      if (action.do !== 'setMotif') continue;
      const motif: Motif =
        action.motif === 'Infer'
          ? { kind: 'infer' }
          : { kind: 'star', angle: degrees(action.param1), depth: action.param2 };
      const def = defined(this.#defs.get(action.polygonID), 'definition');
      this.design = mustRun(this.design, { kind: 'setMotifs', motifs: [{ def, motif }] }, this.#newId);
      this.#strands.set(def, generateStrands(indexDesign(this.design).def(def)));
    }
    if (placed) this.expectPlaced(placed);
    if (traced) expectRecordedStrips(this.design, this.#strands, traced.groups);
    return this;
  }

  /** The recordings list every tile with an inferred motif. */
  expectPlaced(placed: readonly Placed[]): void {
    const index = indexDesign(this.design);
    const inferred = this.design.groups.flatMap((group, g) =>
      index
        .tiles(group.id)
        .filter((tile) => tile.def.motif.kind === 'infer')
        .map((tile) => [g, tile.position]),
    );
    expect(inferred).toEqual(placed.map(({ group, tile }) => [group, tile]));
    for (const { group, tile, strands } of placed) this.expectStrands(group, tile, strands);
  }

  expectStrands(group: number, tile: number, wanted: readonly RecordedStrand[]): void {
    const strands = this.strands(group, tile);
    expect(strands, `tile ${tile}`).toHaveLength(wanted.length);
    const edges = shapeEdges(tileAt(this.design, group, tile).def.shape).length;
    wanted.forEach((strand, s) => {
      expectStrand(defined(strands[s], 'strand'), strand, edges, `tile ${tile} strand ${s}`);
    });
  }

  strands(group: number, tile: number) {
    const placed = tileAt(this.design, group, tile);
    return placeStrands(placed.def.shape, placed.tile.ownStrands ?? []);
  }

  /** By their place in the only group. */
  unpaired(): readonly number[] {
    return unpairedTiles(this.design).map((tile) => indexDesign(this.design).tile(tile).position);
  }

  /** With tiles by their place in the group. */
  strips(group: number) {
    const index = indexDesign(this.design);
    return traceGroup(this.design, groupAt(this.design, group), this.#strands).strips.map(
      ({ path, lengths }) => ({
        lengths,
        path: path.map(({ strand: { tile, strand }, reversed }) => ({
          tile: index.tile(tile).position,
          strand,
          reversed,
        })),
      }),
    );
  }
}

describe('squares between octagons, as in Fig. 6 of the journal paper', () => {
  const { input, steps, save, changeNeighbours, flatterStars } = recorded.journalFigure6;

  test('setting the motif empties the squares, and inferring fills them', () => {
    const canvas = new Canvas(input);
    for (const step of steps) canvas.play(step);
  });
  test('saved files lose the inferred strands, and inferring again brings them back', () => {
    const canvas = new Canvas(save.savedText);
    canvas.play({ actions: [], traced: save.reload.traced });
    canvas.play(save.thenInfer);
  });
  test('changing the neighbours infers the squares again', () => {
    const { actions, placed: stale } = defined(changeNeighbours.steps[0], 'step');
    const canvas = new Canvas(input).play({ actions });
    // The legacy app left the old strands there. Now they are the same as in the recording where the motifs were
    // changed first and Infer was pressed after that.
    expect(stale).not.toEqual(flatterStars.placed);
    canvas.play({ ...flatterStars, actions: [] });
    expect(mustRun(canvas.design, { kind: 'inferMotifs' }, idSource('new'))).toEqual(canvas.design);

    // Also squares that were empty in between, because their strands didn't meet.
    expect(canvas.unpaired().length).toBeGreaterThan(0);
    const { palette } = openText(input).design;
    const motifs = palette
      .filter(({ motif }) => motif.kind === 'star')
      .map(({ id, motif }) => ({ def: id, motif }));
    const octagons = motifs.filter(({ def }) => indexDesign(canvas.design).def(def).motif.kind === 'star');
    canvas.design = mustRun(canvas.design, { kind: 'setMotifs', motifs: octagons }, idSource('new'));
    canvas.expectPlaced(defined(defined(steps[1], 'step').placed, 'inferred strands'));
  });

  test('squares that were not inferred yet stay empty when the neighbours change', () => {
    const [setInfer, , ...changes] = defined(changeNeighbours.steps[0], 'step').actions;
    const canvas = new Canvas(input).play({ actions: [defined(setInfer, 'action'), ...changes] });
    canvas.expectPlaced(defined(defined(steps[0], 'step').placed, 'empty squares'));
    expect(canvas.unpaired()).toEqual([]);
  });

  test('strips keep their colors through squares that are inferred again', () => {
    const canvas = new Canvas(input);
    for (const step of steps) canvas.play(step);
    const trace = (design: Design) =>
      design.groups.map((group) => traceGroup(design, group.id, generatedStrands(design)));
    const before = trace(canvas.design);
    const color = defined(hexColor('#F00'), 'color');
    const strips = before.flatMap((group) => group.strips.map((strip) => strandsOf(strip, group)));
    const newId = idSource('new');
    const colors = [{ id: colorGroupId('red'), color, name: 'Red', strips }];
    const painted = mustRun(canvas.design, { kind: 'setColors', colors }, newId);
    const motifs = painted.palette.flatMap(({ id, motif }) =>
      motif.kind === 'star' ? [{ def: id, motif: { ...motif, angle: degrees(motif.angle - 2) } }] : [],
    );
    const edited = mustRun(painted, { kind: 'setMotifs', motifs }, newId);
    expect(edited.groups).not.toEqual(painted.groups);
    // Every strand still connects the same edges, and has its color.
    const named = (design: Design) =>
      new Set(design.colors[0]?.strips.flat().map(({ tile, strand }) => `${tile}/${strand}`));
    expect(named(edited).size).toBe(named(painted).size);
    const [found] = recolorStrips(edited.colors, trace(edited));
    expect(found?.strips).toHaveLength(strips.length);
  });
  test('squares whose strands do not meet stay empty, and are listed', () => {
    const canvas = new Canvas(input).play(flatterStars);
    // The legacy app only mentions them on the console, one message for each.
    expect(canvas.unpaired()).toHaveLength(flatterStars.logged.length);
    for (const { group, tile, strands } of flatterStars.placed) {
      expect(canvas.unpaired().includes(tile), `tile ${tile} of ${group}`).toBe(strands.length === 0);
    }
  });
});

test('strands at right angles to the edges are never paired', () => {
  const { perpendicular } = recorded;
  new Canvas(perpendicular.input).play(perpendicular);
});

describe('strands that are not symmetric about the middle of an edge', () => {
  /** The only inferred tile that sees two strand ends. */
  const TILE = 2;
  test.each(['unevenEdges', 'offCentre'] as const)('%s: they go straight on in the inferred tile', (name) => {
    const { input, actions, placed, traced } = recorded[name];
    const canvas = new Canvas(input).play({ actions });
    // The legacy app copied the neighbour's proportions and angles without mirroring them.
    for (const { group, tile, strands } of placed) {
      if (tile !== TILE) {
        canvas.expectStrands(group, tile, strands);
        continue;
      }
      const [strand] = canvas.strands(group, tile);
      const [old] = strands;
      expect(strands).toHaveLength(1);
      for (const which of ['start', 'end'] as const) {
        const [end, before] = [defined(strand, 'strand')[which], defined(old, 'recorded strand')[which]];
        expect(end.edge).toBe(before.edge);
        expectNear(end.proportion, 1 - before.proportion, 1e-6, `${which} proportion`);
        expectNear(end.angle, Math.PI - before.angle, 1e-6, `${which} angle`);
        expect(Math.abs(end.angle - before.angle)).toBeGreaterThan(0.4);
      }
    }

    // Strands 1/0, 2/0 and 8/0 are one strip now, without a crease between them.
    const strips = canvas.strips(0);
    const isThrough = (path: readonly { readonly tile: number }[]) => path.some(({ tile }) => tile === TILE);
    const [through, ...more] = strips.filter(({ path }) => isThrough(path));
    expect(more).toEqual([]);
    expect(through?.path.map(({ tile }) => tile)).toEqual([1, TILE, 8]);
    const [own] = canvas.strands(0, TILE).map(strandLengths);
    const [[first], [second]] = [defined(own?.[0], 'segment'), defined(own?.[1], 'segment')];
    const side = 20.615528;
    expectLengths(
      defined(through, 'strip').lengths,
      [[side], [side + (first ?? 0)], [(second ?? 0) + side], [side]],
      LENGTH_TOLERANCE,
      'strip through the inferred tile',
    );
    // All other strips are as recorded.
    const others = (traced?.groups[0] ?? []).filter(
      ({ path }) => !path.some(({ tile }) => [1, 2, 8].includes(tile)),
    );
    const mine = strips.filter(({ path }) => !isThrough(path));
    expect(mine.map(({ path }) => path)).toEqual(
      others.map(({ path }) => path.map(({ tile, strand, reversed }) => ({ tile, strand, reversed }))),
    );
    others.forEach(({ lengths }, i) => {
      expectLengths(defined(mine[i], 'strip').lengths, lengths, LENGTH_TOLERANCE, `other strip ${i}`);
    });
  });
});

test('inferred tiles that touch never get a strand across the edge between them', () => {
  const canvas = new Canvas(recorded.touchingTiles.input);
  for (const step of recorded.touchingTiles.steps) canvas.play(step);
});

test('a tile whose strands cannot be paired does not stop the others', () => {
  const { input, actions, placed } = recorded.oneJoinedEdge;
  const canvas = new Canvas(input).play({ actions });
  // The legacy app throws at tile 14 and never gets to tile 15.
  for (const { group, tile, strands } of placed) {
    if (tile !== 15) canvas.expectStrands(group, tile, strands);
  }
  expect(placed.at(-1)).toEqual({ group: 0, tile: 15, strands: [] });
  expect(canvas.strands(0, 14)).toHaveLength(0);
  expect(canvas.strands(0, 15)).toHaveLength(2);
  expect(canvas.unpaired()).toEqual([14]);
});

test('an inferred tile that no strand arrives at is empty, but not listed', () => {
  const { input, actions } = recorded.unevenEdges;
  const [set, ...others] = actions;
  if (!set) throw new Error('No actions');
  const canvas = new Canvas(input).play({ actions: [set] });
  // Nothing was inferred yet.
  expect(canvas.unpaired()).toEqual([]);
  canvas.play({ actions: others });
  for (const tile of [0, 4]) expect(canvas.strands(0, tile)).toHaveLength(0);
  // One strand arrives at tile 4, and none at tile 0.
  expect(canvas.unpaired()).toEqual([4]);
});

test('strands that run parallel are not paired, although rounded angles make them meet far away', () => {
  // Two sides of the outer triangles are joined, and the strands that arrive there run in the same direction.
  // They used to be paired, with a corner 240,000 px away.
  const newId = idSource('new');
  const { design: start } = openText(corpusText('gallery/royalty'));
  const triangle = defined(
    start.palette.find(({ shape }) => shapeEdges(shape).length === 3),
    'triangle',
  );
  const motifs = [{ def: triangle.id, motif: { kind: 'infer' } }] as const;
  const empty = mustRun(start, { kind: 'setMotifs', motifs }, newId);
  const design = mustRun(empty, { kind: 'inferMotifs' }, newId);
  const triangles = indexDesign(design)
    .tiles(groupAt(design, 0))
    .filter(({ def }) => def.id === triangle.id);
  expect(triangles).toHaveLength(8);
  expect(triangles.map(({ tile }) => tile.ownStrands)).toEqual(triangles.map(() => []));
  expect(unpairedTiles(design)).toEqual(triangles.map(({ id }) => id));
});

test('an inferred tile that was joined later is not listed, because it can be inferred now', () => {
  const newId = idSource('new');
  let design = EMPTY_DESIGN;
  for (const motif of [{ kind: 'star', angle: degrees(60), depth: 1 }, { kind: 'infer' }] as const) {
    const def = regularTileDef(4, newId);
    if (!def.ok) throw new Error('Refused');
    design = mustRun(design, { kind: 'addTileDef', def: { ...def.value, motif } }, newId);
  }
  const [star, inferred] = design.palette.map((def) => def.id);
  if (!star || !inferred) throw new Error('No definitions');
  design = mustRun(design, { kind: 'placeTile', def: inferred, at: identity() }, newId);
  design = mustRun(design, { kind: 'inferMotifs' }, newId);
  for (const edge of [1, 3]) {
    const moving = { def: star, edge: edgeIndex(1, 4) };
    const fixed = edgeAt(design, [0, 0, edge]);
    design = mustRun(design, { kind: 'joinEdges', fixed, moving, planar: true }, newId);
  }
  const strands = (from: Design) => tileAt(from, 0, 0).tile.ownStrands;
  expect(strands(design)).toEqual([]);
  expect(unpairedTiles(design)).toEqual([]);
  expect(strands(mustRun(design, { kind: 'inferMotifs' }, newId))).toHaveLength(2);
});

test('strands that arrive at any place and angle go straight on, and are traced as one strip', async () => {
  const newId = idSource('new');
  const { input } = recorded.unevenEdges;
  const { design: start } = openText(input);
  const [plain, inferred] = start.palette.map((def) => def.id);
  if (!plain || !inferred) throw new Error('No definitions');
  /** Hundredths, because fast-check prefers doubles very close to 0. */
  const between = (min: number, max: number) => fc.integer({ min, max }).map((n) => n / 100);
  const template: fc.Arbitrary<CustomTemplate> = fc.record({
    // As in the recording, so that strands arrive at two neighbouring edges of an inferred tile.
    edges: fc.constant({
      kind: 'manual',
      pairs: [{ start: edgeIndex(0, 4), end: edgeIndex(3, 4), flipped: false }],
    }),
    startOffset: between(-45, 45),
    endOffset: between(-45, 45),
    symmetry: fc.constantFrom('mirrorExtend', 'mirrorTruncate', 'none'),
    controlPoints: fc.array(fc.record({ x: between(-40, 40), y: between(10, 60) }), {
      minLength: 1,
      maxLength: 2,
    }),
  });
  let checked = 0;
  await fc.assert(
    fc.property(fc.array(template, { minLength: 1, maxLength: 2 }), (templates) => {
      const motifs = [
        { def: plain, motif: { kind: 'custom', templates } },
        { def: inferred, motif: { kind: 'infer' } },
      ] as const;
      const empty = mustRun(start, { kind: 'setMotifs', motifs }, newId);
      // A strand that leaves its tile arrives at the edge from the wrong side.
      const def = defined(empty.palette[0], 'definition');
      const corners = generateStrands(def).flatMap(({ vertices }) => vertices.slice(1, -1));
      fc.pre(corners.every((corner) => contains(shapeVertices(def.shape), corner)));
      const design = mustRun(empty, { kind: 'inferMotifs' }, newId);
      const index = indexDesign(design);
      const { strips, strands } = traceGroup(design, groupAt(design, 0), generatedStrands(design));
      /** One end of a strand in the group: where it is and which way the strand goes from there. */
      const endOf = ({ strand: { tile, strand }, reversed }: Strip['path'][number], isEntry: boolean) => {
        const { start, end, vertices } = defined(strands.get(tile)?.[strand], 'strand');
        const { point, bend } = isEntry === reversed ? end : start;
        const next = defined(vertices.at(isEntry === reversed ? -2 : 1), 'next vertex');
        const place = (p: Point<'tile'>) => apply(index.tile(tile).toGroup, p);
        // If a strand bends right at the edge, that says how it goes on there.
        const towards = bend ? add(point, bend.heading) : next;
        return { at: place(point), into: subtract(place(towards), place(point)) };
      };
      for (const { path } of strips) {
        path.forEach((step, i) => {
          if (index.tile(step.strand.tile).def.id !== inferred) return;
          const [before, after] = [path[i - 1], path[i + 1]];
          if (!before || !after) throw new Error(`Strand ${i} of ${path.length} has no neighbour`);
          for (const [one, other] of [
            [endOf(before, false), endOf(step, true)],
            [endOf(step, false), endOf(after, true)],
          ] as const) {
            expectNear(distance(one.at, other.at), 0, 1e-3, 'gap');
            const turn = Math.atan2(cross(one.into, other.into), -dot(one.into, other.into));
            // The cosine of an angle is rounded to 3 decimals, which matters most for very flat strands.
            expectNear(turn, 0, Math.acos(0.9995), 'turn');
            checked++;
          }
        });
      }
    }),
    { seed: 20150729, numRuns: 300 },
  );
  expect(checked).toBeGreaterThan(200);
});

test('says so when no tile has an inferred motif', () => {
  const canvas = new Canvas(recorded.unevenEdges.input);
  expect(() => canvas.play({ actions: [{ do: 'infer' }] })).toThrow('nothingToInfer');
});

describe('strands from an earlier time', () => {
  const newId = idSource('new');
  const along = (start: number, end: number): StrandSpec => ({
    start: { edge: edgeIndex(start, 4), proportion: 0.5 },
    end: { edge: edgeIndex(end, 4), proportion: 0.5 },
    path: { kind: 'absolute', points: [] },
  });

  /** left, middle and right are squares in a row. The last two are inferred, and all have strands already. */
  function row(rightFirst: boolean): {
    readonly design: Design;
    readonly middle: number;
    readonly right: number;
  } {
    let design = EMPTY_DESIGN;
    for (const motif of [{ kind: 'none' }, { kind: 'infer' }] as const) {
      const def = regularTileDef(4, newId);
      if (!def.ok) throw new Error('Refused');
      design = mustRun(design, { kind: 'addTileDef', def: { ...def.value, motif } }, newId);
    }
    const [plain, inferred] = design.palette.map((def) => def.id);
    const add = (at: EdgeAt, def: TileDefId, edge: number) => {
      const moving = { def, edge: edgeIndex(edge, 4) };
      const fixed = edgeAt(design, at);
      design = mustRun(design, { kind: 'joinEdges', fixed, moving, planar: true }, newId);
    };
    const infer = defined(inferred, 'definition');
    // Edge 3 is on the right and edge 1 on the left.
    const first = { kind: 'placeTile', def: rightFirst ? infer : defined(plain, 'definition') } as const;
    design = mustRun(design, { ...first, at: identity() }, newId);
    if (rightFirst) {
      add([0, 0, 1], infer, 3);
      add([0, 1, 1], defined(plain, 'definition'), 3);
    } else {
      add([0, 0, 3], infer, 1);
      add([0, 1, 3], infer, 1);
    }
    const [left, right] = rightFirst ? [2, 0] : [0, 2];
    const own = new Map([
      [left, along(3, 0)],
      [1, along(1, 3)],
      [right, along(1, 0)],
    ]);
    const group = defined(design.groups[0], 'group');
    if (group.kind !== 'exact') throw new Error('Expected an exact group');
    const tiles = group.tiles.map((tile, t) => ({ ...tile, ownStrands: [defined(own.get(t), 'strand')] }));
    return { design: { ...design, groups: [{ ...group, tiles }] }, middle: 1, right };
  }
  const strandCounts = (design: Design, tiles: readonly number[]) =>
    tiles.map((t) => tileAt(design, 0, t).tile.ownStrands?.length ?? 0);

  test('are seen by inferred tiles that come before', () => {
    // The middle tile sees the old strand on the right and gets a new one. The right tile sees one strand end,
    // which it can't pair, so it is left empty.
    const { design, middle, right } = row(false);
    const inferred = mustRun(design, { kind: 'inferMotifs' }, newId);
    expect(strandCounts(inferred, [middle, right])).toEqual([1, 0]);
  });
  test('are not seen by inferred tiles that come after, which see the new ones', () => {
    // The right tile comes first and can't pair the one strand end it sees. That leaves the middle tile with
    // one end too.
    const { design, middle, right } = row(true);
    const inferred = mustRun(design, { kind: 'inferMotifs' }, newId);
    expect(strandCounts(inferred, [middle, right])).toEqual([0, 0]);
  });
  test('stay after a motif changes, except on the tiles next to it', () => {
    const { design, middle, right } = row(false);
    const plain = defined(design.palette[0], 'definition').id;
    const motif = { kind: 'star', angle: degrees(60), depth: 1 } as const;
    const edited = mustRun(design, { kind: 'setMotifs', motifs: [{ def: plain, motif }] }, newId);
    const strands = (of: Design, t: number) => tileAt(of, 0, t).tile.ownStrands;
    // Two strands arrive from the star now, and the old one from the right. They can't be paired.
    expect(strands(edited, middle)).toEqual([]);
    // This tile is only joined to another inferred one. What it would get is out of date, but nobody asked.
    expect(strands(edited, right)).toEqual(strands(design, right));
    expect(strandCounts(edited, [right])).toEqual([1]);
  });
  test('are copied with a group', () => {
    const { design } = row(false);
    const copied = mustRun(design, { kind: 'copyGroup', group: groupAt(design, 0) }, newId);
    const strands = (g: number) => defined(copied.groups[g], 'group').tiles.map((tile) => tile.ownStrands);
    expect(strands(1)).toEqual(strands(0));
  });
});
