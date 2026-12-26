import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { colorGroupId, defined, degrees, edgeIndex, hexColor, type TileDefId } from '../../src/core/brand.ts';
import { contains } from '../../src/core/geometry/polygon.ts';
import { apply, identity, type Point } from '../../src/core/geometry/space.ts';
import { add, cross, distance, dot, subtract } from '../../src/core/geometry/vector.ts';
import { type Design, EMPTY_DESIGN } from '../../src/core/model/design.ts';
import { allTiles, indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeEdges, shapeVertices } from '../../src/core/model/shape.ts';
import { type CustomTemplate, isDrawn, type Motif, type TileShape } from '../../src/core/model/tile.ts';
import { fillTile, type WhyEmpty } from '../../src/core/pattern/fill.ts';
import { type Strand, strandLengths } from '../../src/core/pattern/strand.ts';
import { strandsIn } from '../../src/core/pattern/strandsIn.ts';
import { recolorStrips, strandsOf } from '../../src/core/trace/recolor.ts';
import type { Strip } from '../../src/core/trace/strip.ts';
import { traceDesign } from '../../src/core/trace/traceDesign.ts';
import { traceGroup } from '../../src/core/trace/traceGroup.ts';
import { regularTileDef } from '../../src/core/typed/newTileDef.ts';
import { edgeAt, groupAt, mustRun, tileAt } from '../support/commands.ts';
import {
  expectLengths,
  expectNear,
  expectStrand,
  idSource,
  LENGTH_TOLERANCE,
  openCorpus,
  openExactText,
  openText,
} from '../support/compare.ts';
import { uncropped } from '../support/crops.ts';
import { generateStrands, strandsOn } from '../support/drawn.ts';
import {
  corpusText,
  type RecordedStrand,
  type RecordedTrace,
  recordedScenario,
} from '../support/recordings.ts';
import { expectSameAfterSaving } from '../support/savedFile.ts';
import { conflictCount } from '../support/surfaces.ts';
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

  /** `nowEmpty` has tiles that got strands in the legacy app, and get none now. */
  play({ actions, placed, traced }: Step, nowEmpty: readonly number[] = []): this {
    for (const action of actions) {
      // The legacy app waited for a click on Infer. Now there is nothing to click.
      if (action.do !== 'setMotif') continue;
      const motif: Motif =
        action.motif === 'Infer'
          ? { kind: 'infer' }
          : { kind: 'star', angle: degrees(action.param1), depth: action.param2 };
      const def = defined(this.#defs.get(action.polygonID), 'definition');
      this.design = mustRun(this.design, { kind: 'setMotifs', motifs: [{ def, motif }] }, this.#newId);
      const changed = indexDesign(this.design).def(def);
      if (isDrawn(changed)) this.#strands.set(def, generateStrands(changed));
    }
    if (placed) this.expectPlaced(placed, nowEmpty);
    if (traced) expectRecordedStrips(this.design, this.#strands, traced.groups);
    return this;
  }

  /** The recordings list every tile with an inferred motif. */
  expectPlaced(placed: readonly Placed[], nowEmpty: readonly number[] = []): void {
    const index = indexDesign(this.design);
    const inferred = this.design.groups.flatMap((group, g) =>
      index
        .tiles(group.id)
        .filter((tile) => tile.def.motif.kind === 'infer')
        .map((tile) => [g, tile.position]),
    );
    expect(inferred).toEqual(placed.map(({ group, tile }) => [group, tile]));
    for (const { group, tile, strands } of placed) {
      expect(strands.length > 0 || !nowEmpty.includes(tile)).toBe(true);
      this.expectStrands(group, tile, nowEmpty.includes(tile) ? [] : strands);
    }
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
    return strandsOn(this.design, tileAt(this.design, group, tile).id).strands;
  }

  /** The tiles of the only group that are empty for this reason, by their place. */
  empty(why: WhyEmpty): readonly number[] {
    const [group] = this.design.groups;
    return indexDesign(this.design)
      .tiles(defined(group, 'group').id)
      .filter(({ id }) => strandsOn(this.design, id).whyEmpty === why)
      .map(({ position }) => position);
  }

  /** With tiles by their place in the group. */
  strips(group: number) {
    const index = indexDesign(this.design);
    return traceGroup(this.design, groupAt(this.design, group), { stored: this.#strands }).strips.map(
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

/**
 * Between flatter stars, two of the four strands in each of these squares stick out of it by 5 px. The legacy app drew them
 * over the tiles next door. Now such a tile stays empty and says why.
 */
const LEAVING_WITH_FLATTER_STARS = [1, 3, 6, 8];

describe('squares between octagons, as in Fig. 6 of the journal paper', () => {
  const { input, steps, save, changeNeighbours, flatterStars } = recorded.journalFigure6;
  const [set, filled] = steps.map((step) => defined(step, 'step'));

  test('are filled as soon as they are inferred', () => {
    // The legacy app emptied them first, and filled them with the next step.
    const canvas = new Canvas(input).play({ actions: defined(set, 'step').actions });
    canvas.play({ ...defined(filled, 'step'), actions: [] });
  });
  test('are filled in a saved file, although it has nothing about that', () => {
    const canvas = new Canvas(save.savedText);
    expect(canvas.empty('noPairs')).toEqual([]);
    canvas.play({ ...save.thenInfer, actions: [] });
  });
  test('follow when the tiles next to them change', () => {
    const { actions, placed: stale } = defined(changeNeighbours.steps[0], 'step');
    const canvas = new Canvas(input).play({ actions });
    // The legacy app left the old strands there. Now they are the same as in the recording where the motifs were
    // changed first and Infer was pressed after that.
    expect(stale).not.toEqual(flatterStars.placed);
    canvas.play({ placed: flatterStars.placed, actions: [] }, LEAVING_WITH_FLATTER_STARS);

    // Also squares that were empty in between, because their strands didn't meet.
    expect(canvas.empty('noPairs').length).toBeGreaterThan(0);
    const { palette } = openText(input).design;
    const motifs = palette
      .filter(({ motif }) => motif.kind === 'star')
      .map(({ id, motif }) => ({ def: id, motif }));
    const octagons = motifs.filter(({ def }) => indexDesign(canvas.design).def(def).motif.kind === 'star');
    canvas.design = mustRun(canvas.design, { kind: 'setMotifs', motifs: octagons }, idSource('new'));
    canvas.expectPlaced(defined(filled?.placed, 'inferred strands'));
  });

  test('strips keep their colors through them when the angle of the stars changes', () => {
    const canvas = new Canvas(input);
    for (const step of steps) canvas.play({ actions: step.actions });
    const before = traceDesign(canvas.design);
    const color = defined(hexColor('#F00'), 'color');
    const strips = before.flatMap((group) => group.strips.map((strip) => strandsOf(strip, group)));
    const newId = idSource('new');
    const colors = [{ id: colorGroupId('red'), color, strips }];
    const painted = mustRun(canvas.design, { kind: 'setColors', colors }, newId);
    const motifs = painted.palette.flatMap(({ id, motif }) =>
      motif.kind === 'star' ? [{ def: id, motif: { ...motif, angle: degrees(motif.angle - 2) } }] : [],
    );
    const edited = mustRun(painted, { kind: 'setMotifs', motifs }, newId);
    // Every strand still connects the same edges, and has its color.
    const named = (design: Design) =>
      new Set(design.colors[0]?.strips.flat().map(({ tile, strand }) => `${tile}/${strand}`));
    expect(named(edited).size).toBe(named(painted).size);
    const [found] = recolorStrips(edited.colors, traceDesign(edited));
    expect(found?.strips).toHaveLength(strips.length);
  });
  test('stay empty if their strands do not meet, or leave the tile, and say why', () => {
    const { actions, placed, logged } = flatterStars;
    const canvas = new Canvas(input).play({ actions, placed }, LEAVING_WITH_FLATTER_STARS);
    // The legacy app only mentions them on the console, one message for each.
    expect(canvas.empty('noPairs')).toHaveLength(logged.length);
    expect(canvas.empty('leavesTile')).toEqual(LEAVING_WITH_FLATTER_STARS);
    for (const { group, tile, strands } of flatterStars.placed) {
      expect(canvas.empty('noPairs').includes(tile), `tile ${tile} of ${group}`).toBe(strands.length === 0);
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
  for (const { actions, ...step } of recorded.touchingTiles.steps) {
    // Before Infer was clicked, the legacy app had something else there.
    const isInferred = actions.some((action) => action.do === 'infer');
    canvas.play(isInferred ? { actions, ...step } : { actions });
  }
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
  expect(canvas.empty('noPairs')).toEqual([14]);
});

test('an inferred tile that no strand arrives at says so', () => {
  const { input, actions } = recorded.unevenEdges;
  const canvas = new Canvas(input).play({ actions });
  for (const tile of [0, 4]) expect(canvas.strands(0, tile)).toHaveLength(0);
  // One strand arrives at tile 4, and none at tile 0.
  expect(canvas.empty('noStrands')).toEqual([0]);
  expect(canvas.empty('noPairs')).toEqual([4]);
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
  const design = mustRun(start, { kind: 'setMotifs', motifs }, newId);
  const triangles = indexDesign(design)
    .tiles(groupAt(design, 0))
    .filter(({ def }) => def.id === triangle.id);
  expect(triangles).toHaveLength(8);
  for (const { id } of triangles) {
    expect(strandsOn(design, id)).toMatchObject({ strands: [], whyEmpty: 'noPairs' });
  }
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
      const design = mustRun(start, { kind: 'setMotifs', motifs }, newId);
      // A strand that leaves its tile arrives at the edge from the wrong side.
      const def = defined(design.palette[0], 'definition');
      const corners = generateStrands(def).flatMap(({ vertices }) => vertices.slice(1, -1));
      fc.pre(corners.every((corner) => contains(shapeVertices(def.shape), corner)));
      const index = indexDesign(design);
      const { strips, strands } = traceGroup(design, groupAt(design, 0), {
        stored: generatedStrands(design),
      });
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
    { seed: 20150729, numRuns: 400 },
  );
  expect(checked).toBeGreaterThan(200);
});

/** A row of squares, one letter for each: s has a star, i is inferred, and x is empty. */
function row(kinds: string) {
  const newId = idSource('new');
  const motifs: Readonly<Record<string, Motif>> = {
    s: { kind: 'star', angle: degrees(60), depth: 1 },
    i: { kind: 'infer' },
    x: { kind: 'none' },
  };
  const defs = new Map<string, TileDefId>();
  let design = EMPTY_DESIGN;
  for (const [kind, motif] of Object.entries(motifs)) {
    const def = regularTileDef(4, newId);
    if (!def.ok) throw new Error('Refused');
    defs.set(kind, def.value.id);
    design = mustRun(design, { kind: 'addTileDef', def: { ...def.value, motif } }, newId);
  }
  const [first = '', ...others] = kinds;
  const defOf = (kind: string) => defined(defs.get(kind), 'definition');
  design = mustRun(design, { kind: 'placeTile', def: defOf(first), at: identity() }, newId);
  // Edge 3 is on the right and edge 1 on the left.
  others.forEach((kind, i) => {
    const moving = { def: defOf(kind), edge: edgeIndex(1, 4) };
    design = mustRun(design, { kind: 'joinEdges', fixed: edgeAt(design, [0, i, 3]), moving }, newId);
  });
  return { design, defOf, newId };
}

describe('an inferred tile goes by its direct neighbors, and by nothing else', () => {
  const counts = (design: Design) =>
    indexDesign(design)
      .tiles(groupAt(design, 0))
      .map(({ id }) => strandsOn(design, id).strands.length);

  test('and never by another inferred one, whichever comes first', () => {
    expect(counts(row('sis').design)).toEqual([4, 2, 4]);
    // With a strand from the other inferred tile, one of the two would have some.
    for (const kinds of ['siis', 'iis', 'sii']) {
      const { design } = row(kinds);
      const inferred = counts(design).filter((_, t) => kinds[t] === 'i');
      expect(inferred, kinds).toEqual(inferred.map(() => 0));
    }
  });

  test('so it doesn’t matter how it got there', () => {
    const { design, newId } = row('sis');
    const [group] = design.groups;
    const [left, middle, right] = defined(group, 'group').tiles;
    const id = defined(middle, 'tile').id;
    const wanted = strandsOn(design, id).strands;
    const broken = mustRun(design, { kind: 'breakEdge', edge: edgeAt(design, [0, 1, 3]) }, newId);
    expect(strandsOn(broken, id)).toMatchObject({ strands: [], whyEmpty: 'noPairs' });
    const fixed = { tile: id, edge: edgeIndex(3, 4) };
    const moving = { tile: defined(right, 'tile').id, edge: edgeIndex(1, 4) };
    const again = mustRun(broken, { kind: 'joinEdges', fixed, moving }, newId);
    expect(strandsOn(again, id).strands).toEqual(wanted);
    // Without either of them, no strand arrives.
    const alone = mustRun(
      mustRun(broken, { kind: 'breakEdge', edge: { tile: id, edge: edgeIndex(1, 4) } }, newId),
      { kind: 'deleteGroup', group: indexDesign(broken).tile(defined(left, 'tile').id).group.id },
      newId,
    );
    expect(strandsOn(alone, id)).toMatchObject({ strands: [], whyEmpty: 'noStrands' });
  });

  test('also over a link, and then a copy has the same', () => {
    const { design, newId } = row('sis');
    const [, middle, right] = defined(design.groups[0], 'group').tiles;
    const id = defined(middle, 'tile').id;
    const wanted = strandsOn(design, id).strands;
    const a = { tile: id, edge: edgeIndex(3, 4) };
    const b = { tile: defined(right, 'tile').id, edge: edgeIndex(1, 4) };
    const broken = mustRun(design, { kind: 'breakEdge', edge: a }, newId);
    const linked = mustRun(broken, { kind: 'linkEdges', link: { a, b } }, newId);
    expect(linked.groups).toHaveLength(2);
    expect(strandsOn(linked, id).strands).toEqual(wanted);

    const { group } = indexDesign(linked).tile(id);
    const copied = mustRun(linked, { kind: 'copyGroup', group: group.id }, newId);
    const inferred = allTiles(indexDesign(copied)).filter(({ def }) => def.motif.kind === 'infer');
    expect(inferred).toHaveLength(2);
    for (const tile of inferred) expect(strandsOn(copied, tile.id).strands).toEqual(wanted);
    expectSameAfterSaving(copied);
  });

  test('so tiles with the same surroundings share their strands', () => {
    const { design: plain } = openCorpus('gallery/strata');
    const [def] = plain.palette;
    const motifs = [{ def: defined(def, 'definition').id, motif: { kind: 'infer' } as const }];
    const design = mustRun(plain, { kind: 'setMotifs', motifs }, idSource('new'));
    const strands = strandsIn(indexDesign(design));
    const inferred = allTiles(indexDesign(design)).filter((tile) => !isDrawn(tile.def));
    const kinds = new Set(inferred.map(({ id }) => strands.of(id)));
    expect(kinds.size).toBeLessThan(inferred.length / 3);
    for (const shared of kinds) expect(strands.all).toContain(shared);
    expect(new Set(strands.all.map(({ id }) => id)).size).toBe(strands.all.length);
  });
});

describe('an inferred tile is complete or empty', () => {
  const ends = (...all: readonly (readonly [proportion: number, angle: number])[]) =>
    all.map(([proportion, angle]) => ({ proportion, angle: (angle * Math.PI) / 180 }));
  const box = (width: number, height: number): TileShape => ({
    kind: 'measured',
    vertices: [
      { x: -width / 2, y: -height / 2 },
      { x: width / 2, y: -height / 2 },
      { x: width / 2, y: height / 2 },
      { x: -width / 2, y: height / 2 },
    ],
  });
  // Edge 0 is at the top, and edge 2 at the bottom.
  const between = (top: ReturnType<typeof ends>, bottom: ReturnType<typeof ends>) => [top, [], bottom, []];

  test('empty if a strand would leave it', () => {
    // Both lean to the right and meet 50 px from the middle.
    const across = between(ends([0.5, 45]), ends([0.5, 135]));
    expect(fillTile(box(110, 100), across)).toMatchObject({ whyEmpty: null });
    expect(fillTile(box(90, 100), across)).toEqual({ strands: [], whyEmpty: 'leavesTile' });
  });

  test('empty if two strands would run in the same place', () => {
    const [one, twice] = [1, 2].map((count) =>
      between(
        Array.from({ length: count }, () => ends([0.5, 45])).flat(),
        Array.from({ length: count }, () => ends([0.5, 135])).flat(),
      ),
    );
    expect(fillTile(box(110, 100), defined(one, 'strand')).strands).toHaveLength(1);
    expect(fillTile(box(110, 100), defined(twice, 'strands'))).toEqual({
      strands: [],
      whyEmpty: 'onEachOther',
    });
  });

  test('so that strips can still be woven, whichever tile of a design is inferred', () => {
    const reasons = new Map<WhyEmpty | null, number>();
    // Kaleidoscope and Undergrowth had 305 places where strips couldn't take turns, before tiles were either one or the other.
    for (const name of [
      'gallery/kaleidoscope',
      'gallery/undergrowth',
      'gallery/royalty',
      'gallery/rampart',
    ]) {
      const { design } = openCorpus(name);
      const plain = uncropped({ ...design, colors: [] });
      const before = conflictCount(plain);
      for (const { id: def } of plain.palette) {
        const motifs = [{ def, motif: { kind: 'infer' } as const }];
        const inferred = mustRun(plain, { kind: 'setMotifs', motifs }, idSource('new'));
        expect(conflictCount(inferred), name).toBeLessThanOrEqual(before);
        for (const { id } of allTiles(indexDesign(inferred)).filter((tile) => tile.def.id === def)) {
          const { strands, whyEmpty } = strandsOn(inferred, id);
          reasons.set(whyEmpty, (reasons.get(whyEmpty) ?? 0) + 1);
          expect(strands.length > 0).toBe(whyEmpty === null);
        }
      }
    }
    for (const why of [null, 'noPairs', 'leavesTile', 'onEachOther'] as const) {
      expect(reasons.get(why), `${why}`).toBeGreaterThan(0);
    }
  });
});

test('paint in an old file stays on the strands of inferred tiles, whichever way they ran', () => {
  const file = JSON.parse(corpusText('old/5star_infer_v02'));
  // Tile 1 is the first inferred one.
  const at = [0, 1];
  const { patterns } = file.polylist[0].tiles[1];
  expect(patterns).toHaveLength(6);
  patterns.forEach((_: unknown, strand: number) => {
    const strips = [{ patternList: [[...at, strand]] }];
    const text = JSON.stringify({ ...file, colorMap: [{ color: { hex: '#ff0000' }, strips }] });
    for (const { design } of [openText(text), { design: openExactText(text) }]) {
      const [painted] = design.colors[0]?.strips[0] ?? [];
      const { tile, strand: number } = defined(painted, 'painted strand');
      const { start, end } = defined(strandsOn(design, tile).strands[number], 'strand');
      const stored = patterns[strand];
      expect([start.edge, end.edge].toSorted()).toEqual([stored.start.edge, stored.end.edge].toSorted());
    }
  });
});
