// What happens to the colors of a painted design when a motif is edited, compared with what the legacy app did.
import { describe, expect, test } from 'vitest';
import {
  colorGroupId,
  defined,
  degrees,
  edgeIndex,
  hexColor,
  type StrandIndex,
  strandIndex,
  type TileDefId,
} from '../../src/core/brand.ts';
import { moveColors } from '../../src/core/commands/moveColors.ts';
import type { ColorGroup, Design, StrandPart } from '../../src/core/model/design.ts';
import { allTiles, indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import type { Motif, TileDef } from '../../src/core/model/tile.ts';
import { generateStrands } from '../../src/core/pattern/generate.ts';
import { placeStrands } from '../../src/core/pattern/place.ts';
import { matchStrands, type Strand } from '../../src/core/pattern/strand.ts';
import { recolorStrips, strandsOf } from '../../src/core/trace/recolor.ts';
import type { Strip, TracedGroup } from '../../src/core/trace/strip.ts';
import { mustRun } from '../support/commands.ts';
import { idSource, openCorpus } from '../support/compare.ts';
import { corpusText, type RecordedTrace, recordedScenario, type XY } from '../support/recordings.ts';
import { definitionsOf, generatedStrands, traceAll } from '../support/trace.ts';

interface PlacedStrand {
  readonly start: XY;
  readonly end: XY;
  readonly corners: readonly XY[];
}
interface Step {
  readonly do: { readonly kind: string; readonly design?: string; readonly polygonID?: number };
  readonly after?: {
    /** [group][strip], the [tile, strand] pairs of a strip. */
    readonly strips?: readonly (readonly (readonly XY[])[])[];
    readonly colors?: RecordedTrace['colors'];
    readonly motif?: { readonly name: string; readonly param1: number; readonly param2: number };
    readonly strands?: readonly PlacedStrand[];
  };
}

/** The color of each painted strip, by its number in the recording. */
type Paint = Readonly<Record<number, string>>;

/** Repeats a recorded session with commands. Saving and opening again should change nothing, so it is left out. */
class EditReplay {
  #design: Design;
  /** For each definition, how the strands are numbered now, by their number in the recording. */
  readonly #numbers: Map<TileDefId, readonly (StrandIndex | null)[]>;
  readonly #defs: ReadonlyMap<number, TileDefId>;
  readonly #newId = idSource('new');
  /** The strips of the only group, by their number in the recording. */
  #strips: readonly Strip[] = [];

  constructor(name: string) {
    const { design, storedStrands } = openCorpus(name);
    this.#design = design;
    this.#defs = definitionsOf(corpusText(name), design);
    this.#numbers = new Map(
      design.palette.map((def) => [
        def.id,
        matchStrands(defined(storedStrands.get(def.id), 'strands'), generateStrands(def)),
      ]),
    );
  }

  get #traced(): TracedGroup {
    return defined(traceAll(this.#design, generatedStrands(this.#design))[0], 'group');
  }

  /** The colors in the legacy app and here, whenever strip view opens. */
  step({ do: action, after }: Step): { readonly legacy: Paint; readonly now: Paint } | null {
    if (action.kind === 'paint') this.#paint(after?.colors ?? []);
    if (action.kind === 'editMotif') this.#edit(defined(action.polygonID, 'definition'), after);
    if (action.kind !== 'openStripView') return null;
    this.#findStrips(after?.strips?.[0] ?? []);
    const now: Record<number, string> = {};
    const found = recolorStrips(this.#design.colors, [this.#traced]);
    for (const { color, strips } of found) {
      for (const { strip } of strips) now[this.#strips.findIndex((s) => s.index === strip)] = color.color;
    }
    this.#design = { ...this.#design, colors: found.map(({ color }) => color) };
    const legacy = Object.fromEntries(
      (after?.colors ?? []).flatMap(({ hex, strips }) => strips.map(([, strip]) => [strip, hex] as const)),
    );
    return { legacy, now };
  }

  #findStrips(recorded: readonly (readonly XY[])[]): void {
    const tiles = indexDesign(this.#design).tiles(defined(this.#design.groups[0], 'group').id);
    const traced = this.#traced;
    const nameOf = (strands: readonly { readonly tile: string; readonly strand: StrandIndex | null }[]) =>
      strands
        .map(({ tile, strand }) => `${tile}/${strand}`)
        .sort()
        .join(' ');
    const byName = new Map(traced.strips.map((strip) => [nameOf(strandsOf(strip, traced)), strip]));
    expect(byName.size).toBe(recorded.length);
    this.#strips = recorded.map((strands) => {
      const renumbered = strands.map(([t, strand]) => {
        const { id, def } = defined(tiles[t], 'tile');
        return { tile: id, strand: defined(this.#numbers.get(def.id)?.[strand], 'strand') };
      });
      return defined(byName.get(nameOf(renumbered)), 'the same strip');
    });
  }

  #paint(recorded: RecordedTrace['colors']): void {
    const colors = recorded.map(({ hex, strips }, i): ColorGroup => {
      const own = strips.map(([, strip]) => strandsOf(defined(this.#strips[strip], 'strip'), this.#traced));
      return { id: colorGroupId(`color${i}`), color: defined(hexColor(hex), 'color'), strips: own };
    });
    this.#design = mustRun(this.#design, { kind: 'setColors', colors }, this.#newId);
  }

  #edit(polygonID: number, { motif, strands = [] }: NonNullable<Step['after']> = {}): void {
    const def = defined(this.#defs.get(polygonID), 'definition');
    const command = { kind: 'setMotifs', motifs: [{ def, motif: motifFrom(motif) }] } as const;
    this.#design = mustRun(this.#design, command, this.#newId);
    const edited = indexDesign(this.#design).def(def);
    this.#numbers.set(def, matchStrands(placed(edited, strands), generateStrands(edited)));
  }
}

function motifFrom(motif: NonNullable<Step['after']>['motif']): Motif {
  const { name, param1, param2 } = defined(motif, 'motif');
  const angle = degrees(param1);
  if (name === 'Hankin') return { kind: 'hankin', angle, offset: param2 };
  if (name === 'Star' || name === 'Rosette')
    return { kind: name === 'Star' ? 'star' : 'rosette', angle, depth: param2 };
  throw new Error(`Unexpected motif ${name}`);
}

function placed({ shape }: TileDef, strands: readonly PlacedStrand[]): readonly Strand[] {
  const end = ([edge, proportion]: XY) => ({ edge: edgeIndex(edge, shapeEdges(shape).length), proportion });
  return placeStrands(
    shape,
    strands.map(({ start, end: finish, corners }) => ({
      start: end(start),
      end: end(finish),
      path: { kind: 'absolute', points: corners.map(([x, y]) => ({ x, y })) },
    })),
  );
}

const RED = '#F44336';
const BLUE = '#2196F3';
const AMBER = '#FFC107';

/** Strips that now have another color than in the legacy app, by session and step. */
const CHANGED: Readonly<Record<string, { readonly why: string; readonly strips: Paint }>> = {
  'merge 8': {
    why: 'These were put together from several strips. The larger share wins, not the earlier color.',
    strips: { 6: BLUE, 14: AMBER },
  },
  'editTwice 7': {
    why: 'The motif in between joins red and blue strips. The legacy app noticed that only if strip view was opened then, as in step 13.',
    strips: { 8: RED, 9: RED },
  },
  'renumber 6': {
    why: 'It only runs through tiles that were edited, but its strands still connect the same edges.',
    strips: { 19: BLUE },
  },
  'confirmWithoutChanges 5': {
    why: 'These only run through tiles whose motif was confirmed as it was.',
    strips: { 0: RED, 2: RED },
  },
  'confirmWithoutChanges 8': { why: 'As above.', strips: { 0: RED, 2: RED } },
};

describe('editing the motif of a painted design', () => {
  const sessions =
    recordedScenario<Readonly<Record<string, { readonly steps: readonly Step[] }>>>('paint-edit');
  test.each(Object.entries(sessions))('%s', (name, { steps }) => {
    const replay = new EditReplay(defined(steps[0]?.do.design, 'design'));
    steps.forEach((step, i) => {
      const colors = replay.step(step);
      if (!colors) return;
      const change = CHANGED[`${name} ${i}`];
      for (const [strip, color] of Object.entries(change?.strips ?? {})) {
        expect(colors.legacy[Number(strip)], `step ${i}, strip ${strip} is as recorded`).not.toBe(color);
      }
      expect(colors.now, `step ${i}. ${change?.why ?? ''}`).toEqual({ ...colors.legacy, ...change?.strips });
    });
  });
});

describe('a new motif', () => {
  const newId = idSource('new');
  /** Strands on a square, as custom templates from one edge to another. Offsets go towards the first vertex. */
  const lines = (
    ...strands: readonly (readonly [from: number, to: number, start: number, end: number])[]
  ): Motif => ({
    kind: 'custom',
    templates: strands.map(([from, to, startOffset, endOffset]) => ({
      edges: {
        kind: 'manual',
        pairs: [{ start: edgeIndex(from, 4), end: edgeIndex(to, 4), flipped: false }],
      },
      startOffset,
      endOffset,
      symmetry: 'none',
      controlPoints: [],
    })),
  });

  /** Squares that share a definition, with each strand of the first one in a color of its own. */
  function squares(motif: Motif) {
    const { design: start } = openCorpus('starter/squares');
    const def = defined(start.palette[0], 'definition').id;
    const plain = mustRun(start, { kind: 'setMotifs', motifs: [{ def, motif }] }, newId);
    const first = defined(indexDesign(plain).tiles(defined(plain.groups[0], 'group').id)[0], 'tile');
    const strands = generateStrands(first.def);
    const paint = (parts: readonly (StrandPart | undefined)[]): Design => {
      const colors = strands.map((_, i): ColorGroup => {
        const part = parts[i];
        const own = { tile: first.id, strand: strandIndex(i), ...(part ? { part } : {}) };
        const hex = `#00000${i}`;
        return { id: colorGroupId(hex), color: defined(hexColor(hex), 'color'), strips: [[own]] };
      });
      return mustRun(plain, { kind: 'setColors', colors }, newId);
    };
    const change = (design: Design, next: Motif) =>
      mustRun(design, { kind: 'setMotifs', motifs: [{ def, motif: next }] }, newId);
    return { paint, change };
  }
  /** For each strand of the new motif, the number of the old one that its color comes from. */
  const origins = (design: Design) =>
    design.colors.flatMap(({ color, strips }) =>
      strips.flat().map(({ strand, part }) => [strand, Number(color.at(-1)), ...(part ? [part] : [])]),
    );

  test('that is the same as before changes nothing at all', () => {
    const motif = lines([0, 2, 0.1, -0.1], [1, 3, 0, 0]);
    const { paint, change } = squares(motif);
    const design = paint([[0, 0.5], undefined]);
    expect(change(design, structuredClone(motif))).toBe(design);
    // The last one counts if a definition is there twice.
    const def = defined(design.palette[0], 'definition').id;
    const twice = [
      { def, motif: lines() },
      { def, motif },
    ];
    expect(mustRun(design, { kind: 'setMotifs', motifs: twice }, newId)).toBe(design);
    // Neither do strands that only one copy has go away.
    const { design: file } = openCorpus('old/decagons_infer_v02');
    const motifs = file.palette.map((def) => ({ def: def.id, motif: structuredClone(def.motif) }));
    expect(mustRun(file, { kind: 'setMotifs', motifs }, newId)).toBe(file);
  });

  test('gets the color of the nearest strand between the same edges', () => {
    const { paint, change } = squares(lines([0, 2, 0.3, 0.3], [0, 2, -0.3, -0.3], [0, 1, 0, 0]));
    const changed = change(
      paint([]),
      lines([1, 2, 0, 0], [0, 2, -0.2, -0.1], [0, 2, 0.1, 0.4], [0, 2, 0, 0]),
    );
    expect(origins(changed)).toEqual([
      [2, 0],
      [1, 1],
    ]);
  });

  test('gets the color of the strand that is nearest at both ends', () => {
    const { paint, change } = squares(lines([0, 2, 0.1, 0.3]));
    const changed = change(paint([]), lines([0, 2, 0.1, -0.3], [0, 2, 0, 0.2]));
    expect(origins(changed)).toEqual([[1, 0]]);
  });

  test('gets each color once', () => {
    // Both old strands are nearest to the new one at 0.
    const { paint, change } = squares(lines([0, 2, -0.1, -0.1], [0, 2, -0.2, -0.2]));
    expect(origins(change(paint([]), lines([0, 2, 0, 0], [0, 2, 0.4, 0.4])))).toEqual([
      [0, 0],
      [1, 1],
    ]);
    expect(origins(change(paint([]), lines([0, 2, 0, 0])))).toEqual([[0, 0]]);
  });

  test('can run the other way, and then so do painted parts', () => {
    const { paint, change } = squares(lines([0, 2, 0.1, 0.2]));
    const painted = paint([]);
    const colors = painted.colors.map((color) => ({
      ...color,
      strips: color.strips.map((strip) => strip.map((strand) => ({ ...strand, part: [0.1, 0.4] as const }))),
    }));
    const { palette } = change(painted, lines([2, 0, 0.2, 0.1]));
    const tiles = new Set(colors.flatMap(({ strips }) => strips.flat().map(({ tile }) => tile)));
    const turned = moveColors({ ...painted, colors }, { ...painted, colors, palette }, tiles);
    expect(origins(turned)).toEqual([[0, 0, [0.6, 0.9]]]);
  });

  test('leaves the colors on other tiles as they are', () => {
    const { design } = openCorpus('gallery/dendrite_colored');
    const [edited] = design.palette;
    if (!edited) throw new Error('No definition');
    const index = indexDesign(design);
    const onOthers = (colors: Design['colors']) =>
      colors.flatMap(({ color, strips }) =>
        strips.flat().flatMap((ref) => (index.tile(ref.tile).def.id === edited.id ? [] : [[color, ref]])),
      );
    expect(onOthers(design.colors).length).toBeGreaterThan(20);
    const palette = design.palette.map((def) =>
      def === edited ? { ...def, motif: { kind: 'none' } as const } : def,
    );
    const tiles = new Set(
      allTiles(index)
        .filter(({ def }) => def.id === edited.id)
        .map(({ id }) => id),
    );
    const { colors } = moveColors(design, { ...design, palette }, tiles);
    expect(colors).not.toEqual(design.colors);
    expect(onOthers(colors)).toEqual(onOthers(design.colors));
  });
});
