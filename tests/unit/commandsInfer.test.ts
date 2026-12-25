import { describe, expect, test } from 'vitest';
import { defined, degrees, edgeIndex, type TileDefId } from '../../src/core/brand.ts';
import { regularTileDef } from '../../src/core/commands/newTileDef.ts';
import { identity } from '../../src/core/geometry/space.ts';
import { type Design, EMPTY_DESIGN } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import type { Motif } from '../../src/core/model/tile.ts';
import { generateStrands } from '../../src/core/pattern/generate.ts';
import { placeStrands } from '../../src/core/pattern/place.ts';
import type { Strand, StrandSpec } from '../../src/core/pattern/strand.ts';
import { type EdgeAt, edgeAt, groupAt, mustRun, tileAt } from '../support/commands.ts';
import { expectStrand, idSource, openText } from '../support/compare.ts';
import { type RecordedStrand, type RecordedTrace, recordedScenario } from '../support/recordings.ts';
import { expectRecordedStrips } from '../support/trace.ts';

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
interface Once extends Step {
  readonly input: string;
  readonly placed: readonly Placed[];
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
    readonly flatterStars: Step;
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
  test('changing the neighbours leaves inferred strands as they were', () => {
    new Canvas(input).play(defined(changeNeighbours.steps[0], 'step'));
  });
  test('squares whose strands do not meet stay empty', () => {
    new Canvas(input).play(flatterStars);
  });
});

test.each(['unevenEdges', 'offCentre', 'perpendicular'] as const)('%s', (name) => {
  const once = recorded[name];
  new Canvas(once.input).play(once);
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
    if (group.kind !== 'measured') throw new Error('Expected a measured group');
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
  test('are copied with a group', () => {
    const { design } = row(false);
    const copied = mustRun(design, { kind: 'copyGroup', group: groupAt(design, 0) }, newId);
    const strands = (g: number) => defined(copied.groups[g], 'group').tiles.map((tile) => tile.ownStrands);
    expect(strands(1)).toEqual(strands(0));
  });
});
