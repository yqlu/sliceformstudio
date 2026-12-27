// Replays what tests/recorder/scenarios/infer.ts did in the legacy app, see support/recordings.ts.
import { expect, test } from 'vitest';
import { defined, degrees, edgeIndex, type TileId } from '../../src/core/brand.ts';
import type { Design } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import { isDrawn, type Motif } from '../../src/core/model/tile.ts';
import { inferStrands } from '../../src/core/pattern/infer.ts';
import { placeStrands } from '../../src/core/pattern/place.ts';
import { edgeEnds, type Strand } from '../../src/core/pattern/strand.ts';
import { openText } from '../support/compare.ts';
import { generateStrands } from '../support/drawn.ts';
import { expectStrands } from '../support/pattern.ts';
import { type RecordedStrand, recordedScenario } from '../support/recordings.ts';

interface SetMotif {
  readonly do: string;
  readonly polygonID?: number;
  readonly motif?: string;
  readonly param1?: number;
  readonly param2?: number;
}
interface Result {
  readonly actions: readonly SetMotif[];
  readonly placed: readonly {
    readonly group: number;
    readonly tile: number;
    readonly strands: readonly RecordedStrand[];
  }[];
  /** The legacy app only says what went wrong on the console. */
  readonly logged: readonly string[];
}
type Case = Result & { readonly input: string };
const recording = recordedScenario<{
  readonly journalFigure6: {
    readonly input: string;
    readonly steps: readonly Result[];
    readonly flatterStars: Result;
  };
  readonly perpendicular: Case;
  readonly touchingTiles: { readonly input: string; readonly steps: readonly Result[] };
  readonly oneJoinedEdge: Case;
}>('infer');

/** The recorded design with the motifs set as in the recording. */
function prepare(input: string, actions: readonly SetMotif[]): Design {
  const ids: readonly number[] = JSON.parse(input).palette.map(
    (tile: { polygonID: number }) => tile.polygonID,
  );
  const { design } = openText(input);
  const motifs = new Map<number | undefined, Motif>();
  for (const { do: what, polygonID, motif, param1, param2 } of actions) {
    if (what !== 'setMotif') continue;
    motifs.set(
      polygonID,
      motif === 'Infer'
        ? { kind: 'infer' }
        : { kind: 'star', angle: degrees(defined(param1, 'angle')), depth: defined(param2, 'depth') },
    );
  }
  return {
    ...design,
    palette: design.palette.map((def, i) => ({ ...def, motif: motifs.get(ids[i]) ?? def.motif })),
  };
}

type Inferred = ReadonlyMap<TileId, readonly Strand[] | null>;

/** Without looking at other inferred tiles. */
function infer(design: Design): Inferred {
  const index = indexDesign(design);
  const inferred = new Map<TileId, readonly Strand[] | null>();
  for (const { id } of design.groups) {
    for (const placed of index.tiles(id)) {
      if (placed.def.motif.kind !== 'infer') continue;
      const { shape } = placed.def;
      const across = shapeEdges(shape).map((_, edge, { length }) => {
        const partner = index.partner({ tile: placed.id, edge: edgeIndex(edge, length) });
        if (!partner) return [];
        const { def } = index.tile(partner.edge.tile);
        const strands = isDrawn(def) ? generateStrands(def) : [];
        return defined(edgeEnds(strands, shapeEdges(def.shape).length)[partner.edge.edge], 'edge');
      });
      const specs = inferStrands(shape, across);
      inferred.set(placed.id, specs && placeStrands(shape, specs));
    }
  }
  return inferred;
}

/** What was inferred for a tile, by its position in the only group. */
function inferredAt(design: Design, inferred: Inferred) {
  const index = indexDesign(design);
  const tiles = index.tiles(defined(design.groups[0], 'group').id);
  return (tile: number) => {
    const placed = defined(tiles[tile], 'tile');
    const joined = shapeEdges(placed.def.shape).filter((_, edge, { length }) =>
      index.partner({ tile: placed.id, edge: edgeIndex(edge, length) }),
    );
    return { strands: inferred.get(placed.id), joinedEdges: joined.length };
  };
}

function expectRecorded(
  design: Design,
  inferred: Inferred,
  { placed }: Result,
  except: readonly number[] = [],
) {
  const at = inferredAt(design, inferred);
  expect(inferred.size).toBe(placed.length);
  for (const { group, tile, strands } of placed) {
    expect(group).toBe(0);
    if (except.includes(tile)) continue;
    expectStrands(at(tile).strands ?? [], strands, 4, `tile ${tile}`);
  }
}

test('journal Fig. 6: squares between octagons with two different stars', () => {
  const { input, steps } = recording.journalFigure6;
  const [cleared, result] = [defined(steps[0], 'step'), defined(steps[1], 'step')];
  const design = prepare(input, cleared.actions);
  const inferred = infer(design);
  expectRecorded(design, inferred, result);
  // Squares on the outside have two joined edges and still get a strand for each of the four ends there.
  const at = inferredAt(design, inferred);
  const outside = result.placed.map(({ tile }) => at(tile)).filter(({ joinedEdges }) => joinedEdges === 2);
  expect(outside).toHaveLength(8);
  expect(outside.map(({ strands }) => strands?.length)).toEqual(outside.map(() => 2));
});

test('flatter stars: the ends at the outer squares cannot be paired up, so those stay empty', () => {
  const { input, flatterStars } = recording.journalFigure6;
  const design = prepare(input, flatterStars.actions);
  const inferred = infer(design);
  expectRecorded(design, inferred, flatterStars);
  const failed = [...inferred.values()].filter((strands) => strands === null);
  expect(failed).toHaveLength(flatterStars.logged.length);
});

test('strands at right angles to the edges are never paired', () => {
  const { input, ...result } = recording.perpendicular;
  const design = prepare(input, result.actions);
  const inferred = infer(design);
  expectRecorded(design, inferred, result);
  expect([...inferred.values()]).toEqual([null]);
});

test('inferred tiles that touch each other get no strand across their common edge', () => {
  const { input, steps } = recording.touchingTiles;
  const design = prepare(input, defined(steps[0], 'step').actions);
  const once = infer(design);
  expectRecorded(design, once, defined(steps[0], 'step'));
  // A second click changed nothing.
  expectRecorded(design, once, defined(steps[1], 'step'));
});

test('a tile that fails does not keep the ones after it from being inferred', () => {
  // The legacy app throws at tile 14, where two rays can't be paired, and never gets to tile 15.
  const { input, ...result } = recording.oneJoinedEdge;
  const design = prepare(input, result.actions);
  const inferred = infer(design);
  expectRecorded(design, inferred, result, [15]);
  const at = inferredAt(design, inferred);
  expect(result.placed.find(({ tile }) => tile === 15)?.strands).toEqual([]);
  expect(at(14)).toEqual({ strands: null, joinedEdges: 1 });
  expect(at(15).strands).toHaveLength(at(15).joinedEdges);
});

test('ends that cannot be paired up are found out quickly on a large tile', () => {
  // On every edge one strand leans to each side, except on the first, where both lean to the same side.
  const across = Array.from({ length: 18 }, (_, edge) =>
    [1, edge === 0 ? 0.8 : 2].map((angle) => ({ proportion: 0.5, angle })),
  );
  const start = performance.now();
  expect(inferStrands({ kind: 'regular', sides: 18 }, across)).toBeNull();
  // Trying all combinations takes about half a minute.
  expect(performance.now() - start).toBeLessThan(1000);
});
