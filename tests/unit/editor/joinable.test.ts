import * as fc from 'fast-check';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { defined, edgeIndex, type GroupId } from '../../../src/core/brand.ts';
import type { Command } from '../../../src/core/commands/command.ts';
import { freeEdges, sameEdge } from '../../../src/core/commands/edges.ts';
import { execute } from '../../../src/core/commands/execute.ts';
import { distanceToSegment, placeLine } from '../../../src/core/geometry/segment.ts';
import { compose, rotation, translation } from '../../../src/core/geometry/space.ts';
import { distance, midpoint } from '../../../src/core/geometry/vector.ts';
import { type Design, type EdgeRef, EMPTY_DESIGN } from '../../../src/core/model/design.ts';
import { allTiles, edgeInGroup, indexDesign } from '../../../src/core/model/designIndex.ts';
import { shapeEdges } from '../../../src/core/model/shape.ts';
import {
  joinableEdges,
  joinCommand,
  nearestEdge,
  nearestJoinable,
  type PickedEdge,
  searchFor,
  whyNoneFits,
} from '../../../src/editor/canvas/joinable.ts';
import type { Switches } from '../../../src/editor/store/editorState.ts';
import { mustRun } from '../../support/commands.ts';
import { idSource, openCorpus, openExact } from '../../support/compare.ts';
import { largeStrata } from '../../support/largeDesign.ts';
import { choice, commandFrom, EXACT_TILES, RECTANGLE } from '../../support/randomCommands.ts';

const PLAIN: Switches = { linking: false, overlapping: false };
const LINKING: Switches = { linking: true, overlapping: false };

const edgesOf = (design: Design): readonly EdgeRef[] =>
  allTiles(indexDesign(design)).flatMap(({ id, def }) =>
    shapeEdges(def.shape).map((_, i, { length }) => ({ tile: id, edge: edgeIndex(i, length) })),
  );
const found = (design: Design, picked: PickedEdge, switches: Switches = PLAIN): readonly EdgeRef[] =>
  joinableEdges(indexDesign(design), picked, switches).flatMap(({ edges }) => edges.map(({ ref }) => ref));

const switches: fc.Arbitrary<Switches> = fc.record({ linking: fc.boolean(), overlapping: fc.boolean() });

describe('the edges that one can be joined to', () => {
  test('are those that a join isn’t refused for, in any design', async () => {
    const palette = [...EXACT_TILES, RECTANGLE];
    await fc.assert(
      fc.property(fc.array(choice, { maxLength: 10 }), fc.nat(), switches, (choices, n, on) => {
        const newId = idSource('new');
        const design = choices.reduce<Design>(
          (before, made) => {
            const result = execute(before, commandFrom(before, made), newId);
            return result.ok ? result.value : before;
          },
          { ...EMPTY_DESIGN, palette },
        );
        const edges = edgesOf(design);
        const def = defined(design.palette[n % design.palette.length], 'tile').id;
        for (const picked of [edges[n % Math.max(1, edges.length)], { def, edge: edgeIndex(n, 3) }]) {
          if (!picked) continue;
          const accepted = edges.filter((fixed) => execute(design, joinCommand(fixed, picked, on), newId).ok);
          expect(found(design, picked, on)).toEqual(accepted);
        }
      }),
      { seed: 20150729, numRuns: 60 },
    );
  });

  test('can’t be linked if one of them is cropped, but joining them turns the crop off', () => {
    const newId = idSource('new');
    const square = defined(EXACT_TILES[1], 'square');
    const place = (x: number, def = square.id): Command => ({
      kind: 'placeTile',
      def,
      at: translation(x, 0),
    });
    const run = (design: Design, ...commands: readonly Command[]) =>
      commands.reduce((now, command) => mustRun(now, command, newId), design);
    const placed = run({ ...EMPTY_DESIGN, palette: [square, RECTANGLE] }, place(0), place(200), place(400));
    const edgeOf = (design: Design, g: number, edge = 0): EdgeRef => ({
      tile: defined(design.groups[g]?.tiles[0], 'tile').id,
      edge: edgeIndex(edge, 4),
    });
    const corners = [
      { x: -90, y: -90 },
      { x: -90, y: 90 },
      { x: 90, y: 0 },
    ];
    const [cropped, linked] = [0, 1];
    const design = run(
      placed,
      { kind: 'setCrop', group: defined(placed.groups[cropped], 'group').id, crop: { corners, isOn: true } },
      { kind: 'linkEdges', link: { a: edgeOf(placed, linked), b: edgeOf(placed, 2) } },
    );
    const isKept = (now: Design, picked: PickedEdge, on: Switches) =>
      whyNoneFits(searchFor(indexDesign(now), picked, on).goOn(Infinity)) === 'croppedAndLinked';
    for (const g of [cropped, linked]) expect(isKept(design, edgeOf(design, g, 1), PLAIN)).toBe(false);
    expect(isKept(design, edgeOf(design, cropped), LINKING)).toBe(true);
    // The linked ones can still be linked to each other.
    expect(isKept(design, edgeOf(design, linked, 1), LINKING)).toBe(false);
    // One that fits is enough, and other lengths have nothing to do with crops.
    const more = run(design, place(600), place(800, RECTANGLE.id));
    expect(isKept(more, edgeOf(more, linked, 1), LINKING)).toBe(false);
    expect(isKept(more, edgeOf(more, 4), LINKING)).toBe(false);
  });

  test('are none if tiles would overlap everywhere, and then it says so', () => {
    const newId = idSource('new');
    const dodecagon = defined(EXACT_TILES[4], 'dodecagon');
    const placed = mustRun(
      { ...EMPTY_DESIGN, palette: [dodecagon] },
      { kind: 'placeTile', def: dodecagon.id, at: translation(0, 0) },
      newId,
    );
    const tile = defined(placed.groups[0]?.tiles[0], 'tile').id;
    const at = (edge: number) => ({ tile, edge: edgeIndex(edge, 12) });
    // Another one at every fourth edge, so there is no room beside them, and links at those in between and all outer ones.
    const three = [0, 4, 8].reduce(
      (design, edge) =>
        mustRun(
          design,
          { kind: 'joinEdges', fixed: at(edge), moving: { def: dodecagon.id, edge: edgeIndex(0, 12) } },
          newId,
        ),
      placed,
    );
    const free = freeEdges(indexDesign(three), indexDesign(three).tiles(groupOf(three))).map(
      ({ ref }) => ref,
    );
    const beside = free.filter(({ tile: of, edge }) => of === tile && [1, 5].includes(edge));
    const rest = free.filter((edge) => !beside.some((other) => sameEdge(edge, other)));
    expect([beside.length, rest.length % 2]).toEqual([2, 0]);
    const links = rest.flatMap((a, i) => {
      const b = rest[i + 1];
      return i % 2 === 0 && b ? [{ a, b }] : [];
    });
    const picked = { def: dodecagon.id, edge: edgeIndex(0, 12) };
    const why = (on: Switches) =>
      whyNoneFits(searchFor(indexDesign({ ...three, links }), picked, on).goOn(Infinity));
    expect(why(PLAIN)).toBe('tilesWouldOverlap');
    expect(why({ ...PLAIN, overlapping: true })).toBeNull();
    expect(found({ ...three, links }, picked)).toEqual([]);
  });

  test('are found again after a change', () => {
    const newId = idSource('new');
    const [square] = [defined(EXACT_TILES[1], 'square')];
    const place = (x: number): Command => ({ kind: 'placeTile', def: square.id, at: translation(x, 0) });
    const one = mustRun({ ...EMPTY_DESIGN, palette: [square] }, place(0), newId);
    const picked = { def: square.id, edge: edgeIndex(0, 4) };
    expect(found(one, picked)).toHaveLength(4);
    expect(found(mustRun(one, place(100), newId), picked)).toHaveLength(8);
  });

  test('are found in a few milliseconds among 1,160 tiles', () => {
    const design = largeStrata();
    const index = indexDesign(design);
    const [free] = joinableEdges(
      index,
      { def: defined(design.palette[0], 'tile').id, edge: edgeIndex(0, 3) },
      PLAIN,
    );
    expect(free?.edges.length).toBeGreaterThan(50);
    const picked = defined(free?.edges[0], 'edge').ref;
    const start = performance.now();
    joinableEdges(index, picked, LINKING);
    expect(performance.now() - start).toBeLessThan(100);
  });
});

const groupOf = (design: Design) => defined(design.groups[0], 'group').id;
const joinableRefs = (index: ReturnType<typeof indexDesign>, group: GroupId): readonly EdgeRef[] =>
  freeEdges(index, index.tiles(group)).map(({ ref }) => ref);

describe('if it takes long to find them', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  const design = largeStrata();
  const picked = { def: defined(design.palette[0], 'tile').id, edge: edgeIndex(0, 3) };
  const all = found(design, picked);

  /** Every look at the clock takes that many ms. */
  function slowSearch(ms: number) {
    let now = 0;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.spyOn(performance, 'now').mockImplementation(() => {
      now += ms;
      return now;
    });
    // A new switch is a new question.
    const on = { ...PLAIN };
    return { on, search: searchFor(indexDesign(design), picked, on) };
  }
  const refsOf = ({ joinable }: ReturnType<ReturnType<typeof searchFor>['fitting']>) =>
    joinable.flatMap(({ edges }) => edges.map(({ ref }) => ref));

  test('they come bit by bit while somebody is there to see them, and are the same in the end', () => {
    const { search } = slowSearch(2);
    const first = search.fitting();
    expect(first.isComplete).toBe(false);
    expect(search.fitting()).toBe(first);
    vi.advanceTimersByTime(1000);
    expect(search.fitting()).toBe(first);

    const seen: number[] = [];
    const stop = search.subscribe(() => seen.push(refsOf(search.fitting()).length));
    vi.runOnlyPendingTimers();
    vi.runOnlyPendingTimers();
    expect(seen).toHaveLength(2);
    stop();
    vi.runAllTimers();
    expect(seen).toHaveLength(2);

    const stopAgain = search.subscribe(() => seen.push(refsOf(search.fitting()).length));
    vi.runAllTimers();
    stopAgain();
    expect(search.fitting().isComplete).toBe(true);
    expect(seen).toEqual(seen.toSorted((a, b) => a - b));
    expect(refsOf(search.fitting())).toEqual(all);
  });

  test('one that nobody has looked at yet is still found under the pointer', () => {
    const { on, search } = slowSearch(60);
    const known = refsOf(search.fitting());
    const index = indexDesign(design);
    const missing = all.filter((edge) => !known.some((other) => sameEdge(edge, other)));
    expect(missing.length).toBeGreaterThan(0);
    for (const edge of missing.slice(0, 5)) {
      const at = midpoint(placeLine(index.tile(edge.tile).group.toCanvas, edgeInGroup(index, edge)));
      expect(nearestJoinable(index, picked, on, at, 5)).toEqual(edge);
    }
    expect(search.fitting().isComplete).toBe(false);
  });

  test('the nearest ones come first', () => {
    slowSearch(2);
    // So that nearly all of them fit.
    const on = { ...PLAIN, overlapping: true };
    const one = mustRun(design, { kind: 'copyGroup', group: groupOf(design) }, idSource('copy'));
    const both = indexDesign(one);
    const middle = (edge: EdgeRef) =>
      midpoint(placeLine(both.tile(edge.tile).group.toCanvas, edgeInGroup(both, edge)));
    const own = defined(one.groups.at(-1), 'copy').id;
    const edge = defined(joinableRefs(both, own)[0], 'edge');
    const search = searchFor(both, edge, on);
    const fitting = search.fitting();
    expect(fitting.isComplete).toBe(false);
    const known = refsOf(fitting);
    const others = found(one, edge, { ...on }).filter(
      (other) => !known.some((each) => sameEdge(each, other)),
    );
    expect(Math.min(known.length, others.length)).toBeGreaterThan(0);
    const far = (other: EdgeRef) => distance(middle(other), middle(edge));
    expect(Math.max(...known.map(far))).toBeLessThanOrEqual(Math.min(...others.map(far)) + 1e-6);
  });

  test('whoever needs all of them gets all of them', () => {
    const { on, search } = slowSearch(60);
    expect(search.fitting().isComplete).toBe(false);
    expect(found(design, picked, on)).toEqual(all);
  });
});

describe('the nearest edge', () => {
  const opened = openExact('old/labyrinth_two_groups');
  const design: Design = {
    ...opened,
    groups: opened.groups.map((group, i) => ({
      ...group,
      toCanvas: compose(rotation<'canvas'>(0.4 * (i + 1)), group.toCanvas),
    })),
  };
  const index = indexDesign(design);
  const [first] = design.palette;
  const joinable = joinableEdges(index, { def: defined(first, 'tile').id, edge: edgeIndex(0, 3) }, PLAIN);
  const lines = joinable.flatMap(({ group, edges }) =>
    edges.map(({ ref }) => ({ ref, line: placeLine(group.toCanvas, edgeInGroup(index, ref)) })),
  );

  test('is found wherever the groups are and however they are turned', () => {
    expect(joinable.length).toBeGreaterThan(1);
    for (const { ref, line } of lines) {
      const at = midpoint(line);
      const nearest = defined(nearestEdge(joinable, at, 5), 'edge');
      // Two groups can lie on each other.
      const { line: other } = defined(
        lines.find((each) => sameEdge(each.ref, nearest)),
        'line',
      );
      expect(sameEdge(nearest, ref) || distanceToSegment(at, other) < 1e-6).toBe(true);
    }
  });

  test('is never one of the group that somebody has in hand', () => {
    // Edges of one group can lie on each other without being joined, and then they can be.
    const { design: measured } = openCorpus('starter/848');
    const group = defined(measured.groups[0], 'group');
    if (group.kind !== 'measured') throw new Error('Expected a measured group');
    const [missed, ...joins] = group.joins;
    const { a, b } = defined(missed, 'join');
    const incomplete = indexDesign({ ...measured, groups: [{ ...group, joins }] });
    const own = incomplete.group(group.id);
    const at = midpoint(placeLine(own.toCanvas, edgeInGroup(incomplete, a)));
    expect(nearestJoinable(incomplete, b, PLAIN, at, 1)).toEqual(a);
    expect(nearestJoinable(incomplete, b, PLAIN, at, 1, own)).toBeNull();
  });

  test('is none if all are out of reach', () => {
    const { line } = defined(lines[0], 'edge');
    const { x, y } = midpoint(line);
    expect(nearestEdge(joinable, { x: x + 1e5, y }, 14)).toBeNull();
    expect(nearestEdge([], { x, y }, 14)).toBeNull();
  });
});
