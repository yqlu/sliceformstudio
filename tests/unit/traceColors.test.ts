import { describe, expect, test } from 'vitest';
import {
  colorGroupId,
  defined,
  edgeIndex,
  hexColor,
  strandIndex,
  type TileId,
  tileId,
} from '../../src/core/brand.ts';
import { apply } from '../../src/core/geometry/space.ts';
import { distance } from '../../src/core/geometry/vector.ts';
import type { ColorGroup, Design } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import { placeStrands } from '../../src/core/pattern/place.ts';
import type { StrandSpec } from '../../src/core/pattern/strand.ts';
import { type ColoredStrips, recolorStrips, strandsOf } from '../../src/core/trace/recolor.ts';
import type { TracedGroup } from '../../src/core/trace/strip.ts';
import type { StrandTable } from '../../src/core/trace/traceGroup.ts';
import {
  corpusText,
  DESIGNS,
  type RecordedCrop,
  type RecordedGroup,
  type RecordedTrace,
  recordedDesign,
  recordedScenario,
  type XY,
} from '../support/recordings.ts';
import { definitionsOf, openStored, traceAll, withCrop, withGroups } from '../support/trace.ts';

type RecordedColors = RecordedTrace['colors'];

const isPainted = (name: string) => recordedDesign(name).traced.colors.length > 0;

/** Strips as [group, strip], the way recordings have them. */
const recordedForm = (found: readonly ColoredStrips[], traced: readonly TracedGroup[]): RecordedColors =>
  found.map(({ color, strips }) => ({
    hex: color.color,
    name: color.name,
    strips: strips.map(({ group, strip }) => [traced.findIndex((g) => g.group === group), strip]),
  }));

test.each(DESIGNS.filter(isPainted))('%s has its saved colors', (name) => {
  const { design, storedStrands } = openStored(corpusText(name));
  const traced = traceAll(design, storedStrands);
  // The names are those in the file. The legacy app looks them up again, and some hex values have since changed
  // in its palette.
  const withoutNames = (colors: RecordedColors) => colors.map(({ hex, strips }) => ({ hex, strips }));
  expect(withoutNames(recordedForm(recolorStrips(design.colors, traced), traced))).toEqual(
    withoutNames(recordedDesign(name).traced.colors),
  );
});

interface PlacedStrand {
  readonly start: XY;
  readonly end: XY;
  readonly corners: readonly XY[];
}
interface Step {
  readonly do: {
    readonly kind: string;
    readonly polygonID?: number;
    readonly group?: number;
    /** [group, tile, edge] */
    readonly edge?: readonly [number, number, number];
    readonly moving?: readonly [number, number, number];
    readonly fixed?: readonly [number, number, number];
  };
  /** Which of these there are depends on the kind. */
  readonly after?: Partial<RecordedCrop> & {
    /** [group][strip], the [tile, strand] pairs of a strip. Strands have their numbers before cropping. */
    readonly strips?: readonly (readonly (readonly XY[])[])[];
    readonly colors?: RecordedColors;
    /** The strands that every placed copy of an edited definition got. */
    readonly strands?: readonly PlacedStrand[];
    readonly file?: string;
  };
}

/**
 * Halves of strands, as [tile, strand], that start on a crop line. The legacy app lost them. They are strips of
 * their own, and the numbers of the other strips change with them.
 */
const NOW_FOUND: Readonly<Record<string, readonly XY[]>> = {
  halfStrands: [
    [0, 0],
    [0, 5],
    [5, 0],
    [10, 0],
    [10, 1],
  ],
};

/** Strips by the strands they run through, in no particular order. */
const unnumbered = (strips: readonly (readonly XY[])[]) =>
  strips.map((strip) => JSON.stringify(strip)).sort();

/** Repeats a recorded session, comparing strips and colors whenever strip view opens. */
class PaintReplay {
  readonly #lost: readonly XY[];
  #text: string;
  #design: Design;
  #strands: StrandTable;
  #traced: readonly TracedGroup[] = [];
  /** What the recording has instead. */
  #strips: NonNullable<NonNullable<Step['after']>['strips']> = [];
  /** Strip view only traces again if something changed. */
  #isTraced = false;
  #file = '';

  constructor(text: string, lost: readonly XY[]) {
    this.#lost = lost;
    this.#text = text;
    ({ design: this.#design, storedStrands: this.#strands } = openStored(text));
  }

  step({ do: action, after }: Step, where: string): void {
    switch (action.kind) {
      case 'openStripView':
        if (!this.#isTraced) this.#openStripView(defined(after, 'result'), where);
        this.#isTraced = true;
        return;
      case 'paint':
      case 'dragStrip':
      case 'unassignStrip':
      case 'recolorGroup':
      case 'resetAll':
        this.#design = { ...this.#design, colors: this.#colorsFrom(after?.colors ?? []) };
        return;
      case 'editMotif':
        this.#edit(defined(action.polygonID, 'definition'), after?.strands ?? []);
        this.#isTraced = false;
        return;
      case 'clickCropPoints':
      case 'resetCrop':
        this.#design = withCrop(this.#design, after?.enabled ?? true, after?.points ?? []);
        this.#isTraced = false;
        return;
      case 'copyGroup':
      case 'deleteGroup':
      case 'breakEdge':
      case 'joinEdges':
        this.#regroup(action, defined(Array.isArray(after) ? after : null, 'groups'));
        this.#isTraced = false;
        return;
      case 'save':
        this.#file = after?.file ?? this.#file;
        return;
      case 'reopenSavedFile':
        this.#text = this.#file;
        ({ design: this.#design, storedStrands: this.#strands } = openStored(this.#file));
        this.#isTraced = false;
        return;
      case 'open':
      case 'openTileView':
        return;
      default:
        throw new Error(`Unknown step ${action.kind}`);
    }
  }

  #openStripView({ strips = [], colors = [] }: NonNullable<Step['after']>, where: string): void {
    this.#traced = traceAll(this.#design, this.#strands);
    this.#strips = strips;
    const index = indexDesign(this.#design);
    const traced = this.#traced.map((group) =>
      group.strips.map((strip) =>
        strandsOf(strip, group).map(({ tile, strand }): XY => [index.tile(tile).position, strand]),
      ),
    );
    const found = recolorStrips(this.#design.colors, this.#traced);
    const colored = recordedForm(found, this.#traced);
    this.#design = { ...this.#design, colors: found.map(({ color }) => color) };
    if (this.#lost.length === 0) {
      expect(traced, where).toEqual(strips);
      expect(colored, where).toEqual(colors);
      return;
    }
    expect(unnumbered(traced.flat()), where).toEqual(
      unnumbered([...strips.flat(), ...this.#lost.map((strand) => [strand])]),
    );
    const byStrands = (listed: RecordedColors, from: typeof strips) =>
      listed.map(({ hex, name, strips }) => ({
        hex,
        name,
        strips: unnumbered(strips.map(([g, s]) => defined(from[g]?.[s], 'strip'))),
      }));
    expect(byStrands(colored, traced), where).toEqual(byStrands(colors, strips));
  }

  #colorsFrom(recorded: RecordedColors): readonly ColorGroup[] {
    const index = indexDesign(this.#design);
    return recorded.map(({ hex, name, strips }, i) => ({
      id: colorGroupId(`painted${i}`),
      color: defined(hexColor(hex), 'color'),
      name,
      strips: strips.map(([g, s]) => {
        const tiles = index.tiles(defined(this.#design.groups[g], 'group').id);
        return defined(this.#strips[g]?.[s], 'strip').map(([tile, strand]) => ({
          tile: defined(tiles[tile], 'tile').id,
          strand: strandIndex(strand),
        }));
      }),
    }));
  }

  /** Every copy gets new strands, so the colors on them are gone. */
  #edit(polygonID: number, strands: readonly PlacedStrand[]): void {
    const id = definitionsOf(this.#text, this.#design).get(polygonID);
    const def = defined(
      this.#design.palette.find((other) => other.id === id),
      'definition',
    );
    const end = ([edge, proportion]: XY) => ({
      edge: edgeIndex(edge, shapeEdges(def.shape).length),
      proportion,
    });
    const specs = strands.map(
      ({ start, end: finish, corners }): StrandSpec => ({
        start: end(start),
        end: end(finish),
        path: { kind: 'absolute', points: corners.map(([x, y]) => ({ x, y })) },
      }),
    );
    this.#strands = new Map([...this.#strands, [def.id, placeStrands(def.shape, specs)]]);
    const index = indexDesign(this.#design);
    const colors = this.#design.colors.map((color) => ({
      ...color,
      strips: color.strips.map((strip) => strip.filter(({ tile }) => index.tile(tile).def.id !== def.id)),
    }));
    this.#design = { ...this.#design, colors };
  }

  #regroup(action: Step['do'], groups: readonly RecordedGroup[]): void {
    const index = indexDesign(this.#design);
    const ids = this.#design.groups.map((group) => index.tiles(group.id).map((tile) => tile.id));
    const defs = definitionsOf(this.#text, this.#design);
    const taken = new Set<TileId>();
    if (action.kind === 'copyGroup') {
      ids.push(defined(ids[action.group ?? 0], 'group').map((id) => tileId(`copy of ${id}`)));
    } else if (action.kind === 'deleteGroup') {
      ids
        .splice(action.group ?? 0, 1)
        .flat()
        .forEach((id) => {
          taken.add(id);
        });
    } else if (action.kind === 'joinEdges') {
      const [from = 0] = action.moving ?? [];
      const [to = 0] = action.fixed ?? [];
      ids[to] = [...defined(ids[to], 'fixed group'), ...defined(ids[from], 'moving group')];
      ids.splice(from, 1);
    } else {
      // The tiles of a broken group are where they were, up to the 10 px that the two parts move away.
      const [g = 0] = action.edge ?? [];
      const old = defined(ids[g], 'broken group');
      const moved = withGroups(this.#design, groups, defs);
      const parts = [defined(moved.groups[g], 'one part'), defined(moved.groups.at(-1), 'other part')];
      const [one = [], other = []] = parts.map((part) =>
        indexDesign(moved)
          .tiles(part.id)
          .map((tile) => {
            const at = apply(indexDesign(moved).toCanvas(tile), { x: 0, y: 0 });
            const nearest = old.find(
              (id) => distance(apply(index.toCanvas(index.tile(id)), { x: 0, y: 0 }), at) < 15,
            );
            return defined(nearest, 'tile');
          }),
      );
      ids[g] = one;
      ids.push(other);
    }
    const colors = this.#design.colors.map((color) => ({
      ...color,
      strips: color.strips.map((strip) => strip.filter(({ tile }) => !taken.has(tile))),
    }));
    this.#design = { ...withGroups(this.#design, groups, defs, ids), colors };
  }
}

describe.each(['paint', 'paint-edit', 'paint-groups', 'paint-crop'])('%s', (file) => {
  const sessions = recordedScenario<Readonly<Record<string, { readonly steps: readonly Step[] }>>>(file);
  test.each(Object.entries(sessions))('%s', (name, { steps }) => {
    const [first] = steps;
    const { design } = defined(first, 'first step').do as { readonly design?: string };
    const replay = new PaintReplay(corpusText(defined(design, 'design')), NOW_FOUND[name] ?? []);
    steps.forEach((step, i) => {
      replay.step(step, `step ${i} (${step.do.kind})`);
    });
  });
});

describe('recolorStrips', () => {
  const { design, storedStrands } = openStored(corpusText('starter/hexagons'));
  const traced = traceAll(design, storedStrands);
  const [group] = traced;
  if (!group) throw new Error('No group');
  const [a = [], b = []] = group.strips.map((strip) => strandsOf(strip, group));
  const color = (id: string, hex: string, strips: ColorGroup['strips']): ColorGroup => ({
    id: colorGroupId(id),
    color: defined(hexColor(hex), 'color'),
    name: id,
    strips,
  });

  test('the earlier color wins, and a color without strips goes away', () => {
    const found = recolorStrips([color('first', '#F00', [a]), color('second', '#0F0', [a])], traced);
    expect(found).toEqual([
      { color: color('first', '#F00', [a]), strips: [{ group: group.group, strip: 0 }] },
    ]);
  });

  test('one strand is enough to recognize a strip', () => {
    const [found] = recolorStrips([color('first', '#F00', [a.slice(1, 2)])], traced);
    expect(found?.color.strips).toEqual([a]);
  });

  test('two colors with the same hex value become one', () => {
    const found = recolorStrips([color('first', '#F00', [a]), color('second', '#F00', [b])], traced);
    expect(found.map((entry) => entry.color)).toEqual([color('first', '#F00', [a, b])]);
  });

  test('strands that are not there any more are skipped', () => {
    const gone = [{ tile: tileId('nowhere'), strand: strandIndex(0) }];
    expect(recolorStrips([color('first', '#F00', [gone])], traced)).toEqual([]);
  });
});
