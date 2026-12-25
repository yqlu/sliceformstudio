import { describe, expect, test } from 'vitest';
import {
  colorGroupId,
  defined,
  edgeIndex,
  hexColor,
  strandIndex,
  stripIndex,
  type TileId,
  tileId,
} from '../../src/core/brand.ts';
import { apply } from '../../src/core/geometry/space.ts';
import { distance } from '../../src/core/geometry/vector.ts';
import { changeColor, mergeSameColors } from '../../src/core/model/colors.ts';
import type { ColorGroup, Design } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import type { StrandSpec } from '../../src/core/model/tile.ts';
import { placeStrands } from '../../src/core/pattern/place.ts';
import { type PaintPlace, paintStrip } from '../../src/core/trace/paint.ts';
import {
  type ColoredStrips,
  hiddenColors,
  recolorStrips,
  type StripRef,
  strandsOf,
} from '../../src/core/trace/recolor.ts';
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

type RecordedColors = readonly Omit<RecordedTrace['colors'][number], 'name'>[];

const isPainted = (name: string) => recordedDesign(name).traced.colors.length > 0;

/** Strips as [group, strip], the way recordings have them. */
const recordedForm = (found: readonly ColoredStrips[], traced: readonly TracedGroup[]): RecordedColors =>
  found.map(({ color, strips }) => ({
    hex: color.color,
    strips: strips.map(({ group, strip }) => [traced.findIndex((g) => g.group === group), strip]),
  }));

test.each(DESIGNS.filter(isPainted))('%s has its saved colors', (name) => {
  const { design, storedStrands } = openStored(corpusText(name));
  const traced = traceAll(design, storedStrands);
  const wanted = recordedDesign(name).traced.colors.map(({ hex, strips }) => ({ hex, strips }));
  expect(recordedForm(recolorStrips(design.colors, traced), traced)).toEqual(wanted);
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
    readonly color?: string;
    /** [group, strip] */
    readonly strips?: readonly XY[];
    /** [color, place among its strips] */
    readonly from?: XY;
    readonly to?: XY;
    readonly at?: XY | number;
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

/** For each color its strips, as group.strip. */
type ColorList = readonly string[];

/** Steps where strips now have other colors than in the legacy app. */
const CHANGED: Readonly<Record<string, { readonly why: string; readonly now: ColorList | 'as painted' }>> = {
  'paint-groups breakAndJoin, step 13': {
    why: 'Strip 0 was put together from a longer blue piece and a shorter red one. The larger share wins.',
    now: ['#F44336 0.1', '#2196F3 0.0', '#4CAF50 0.14 0.5', '#FFC107 0.9'],
  },
  'paint-crop cropAndUncrop, step 7': {
    why: 'The same strips have the same colors. Only strip 16 is found before 29, by a cut strand they share.',
    now: ['#F44336 0.16 0.29 0.1 0.26 0.14', '#2196F3 0.0 0.17 0.8', '#4CAF50 0.13 0.9'],
  },
  'paint-crop cropAndUncrop, step 13': {
    why: 'The crop hid strip 6, and the legacy app forgot its color.',
    now: ['#F44336 0.3 0.18', '#2196F3 0.1 0.0 0.12', '#4CAF50 0.17 0.13 0.6'],
  },
  'paint-crop strandInTwoStrips, step 7': {
    why: 'A strand that was cut only remembered the last strip it was in, so opening the file moved colors.',
    now: 'as painted',
  },
  'paint-crop halfStrands, step 9': { why: 'As above. Two colors were lost.', now: 'as painted' },
};

/**
 * Halves of strands, as [tile, strand], that start on a crop line. The legacy app lost them. They are strips of
 * their own, and the numbers of the other strips change with them.
 */
const NOW_FOUND: Readonly<Record<string, readonly XY[]>> = {
  'paint-crop halfStrands': [
    [0, 0],
    [0, 5],
    [5, 0],
    [10, 0],
    [10, 1],
  ],
};

/** For each recorded strip of a group, the number of the strip that now runs through the same strands. */
function renumber(
  recorded: readonly (readonly XY[])[],
  traced: readonly (readonly XY[])[],
): readonly number[] {
  const left = traced.map((strip) => JSON.stringify(strip) as string | null);
  return recorded.map((strip) => {
    const now = left.indexOf(JSON.stringify(strip));
    // Two strips can run through parts of the same strand. They keep their order.
    if (now >= 0) left[now] = null;
    return now;
  });
}

const listOf = (colors: RecordedColors): ColorList =>
  colors.map(({ hex, strips }) => [hex, ...strips.map((strip) => strip.join('.'))].join(' '));

/**
 * The legacy app lists a color twice if a group was recolored to that of another one, and then also a strip of it that is
 * painted again. The last place counts.
 */
const withoutRepetition = (colors: RecordedColors): RecordedColors =>
  [...new Set(colors.map(({ hex }) => hex))].map((hex) => {
    const all = colors.filter((color) => color.hex === hex).flatMap(({ strips }) => strips);
    const names = all.map(String);
    return { hex, strips: all.filter((strip, i) => names.lastIndexOf(String(strip)) === i) };
  });

/** Repeats a recorded session, comparing strips and colors whenever strip view opens. */
class PaintReplay {
  readonly #session: string;
  #text: string;
  #design: Design;
  #strands: StrandTable;
  #traced: readonly TracedGroup[] = [];
  /** [group][recorded strip], its number now. */
  #numbers: readonly (readonly number[])[] = [];
  /** Strip view only traces again if something changed. */
  #isTraced = false;
  #file = '';
  #painted: RecordedColors = [];
  /** After an edit, colors depend on the command. commandsColors.test.ts compares them. */
  #isEdited = false;

  constructor(session: string, text: string) {
    this.#session = session;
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
        this.#painted = after?.colors ?? [];
        expect(listOf(this.#afterPainting(action)), where).toEqual(
          listOf(withoutRepetition(this.#renumbered(this.#painted))),
        );
        this.#design = { ...this.#design, colors: this.#colorsFrom(this.#painted) };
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

  /** What the new functions make of the same step. */
  #afterPainting({ kind, color, strips = [], from, to, at }: Step['do']): RecordedColors {
    const { colors } = this.#design;
    const shown = recolorStrips(colors, this.#traced);
    const colorAt = (i: number) => defined(shown[i], 'color').color.color;
    const stripAt = ([i, place]: XY) => defined(shown[i]?.strips[place], 'strip');
    const paint = (before: readonly ColorGroup[], strip: StripRef, place: PaintPlace) =>
      paintStrip(before, this.#traced, strip, place);
    const next = (): readonly ColorGroup[] => {
      switch (kind) {
        case 'paint': {
          const brush = defined(hexColor(defined(color, 'color')), 'color');
          return strips.reduce((before, [g, s]) => {
            const { group } = defined(this.#traced[g], 'group');
            const strip = stripIndex(defined(this.#numbers[g]?.[s], 'strip'));
            return paint(before, { group, strip }, { color: brush });
          }, colors);
        }
        case 'dragStrip': {
          const [i, place] = defined(to, 'place');
          return paint(colors, stripAt(defined(from, 'strip')), { color: colorAt(i), at: place });
        }
        case 'unassignStrip':
          return paint(colors, stripAt(at as XY), { color: null });
        case 'recolorGroup':
          return changeColor(colors, colorAt(at as number), defined(hexColor(color ?? ''), 'color'));
        default:
          return [];
      }
    };
    return recordedForm(recolorStrips(next(), this.#traced), this.#traced);
  }

  #openStripView({ strips = [], colors: recorded = [] }: NonNullable<Step['after']>, where: string): void {
    this.#traced = traceAll(this.#design, this.#strands);
    const index = indexDesign(this.#design);
    const traced = this.#traced.map((group) =>
      group.strips.map((strip) =>
        strandsOf(strip, group).map(({ tile, strand }): XY => [index.tile(tile).position, strand]),
      ),
    );
    this.#numbers = traced.map((group, g) => renumber(strips[g] ?? [], group));
    const found = NOW_FOUND[this.#session];
    if (found) {
      const old = new Set(this.#numbers[0]);
      expect(old, where).not.toContain(-1);
      const others = traced[0]?.filter((_, s) => !old.has(s)) ?? [];
      expect(new Set(others), where).toEqual(new Set(found.map((strand) => [strand])));
      expect(others, where).toHaveLength(found.length);
    } else {
      expect(traced, where).toEqual(strips);
    }
    const colored = recolorStrips(this.#design.colors, this.#traced);
    if (this.#isEdited) return;
    const mine = recordedForm(colored, this.#traced);
    const change = CHANGED[`${this.#session}, ${where}`];
    if (change) {
      const now = change.now === 'as painted' ? listOf(this.#renumbered(this.#painted)) : change.now;
      expect(listOf(this.#renumbered(recorded)), `${where} is recorded as it is now`).not.toEqual(now);
      expect(listOf(mine), `${where}: ${change.why}`).toEqual(now);
    } else {
      expect(listOf(mine), where).toEqual(listOf(this.#renumbered(recorded)));
    }
    // What an editor saves. The legacy app only kept the colors of strips that it could show.
    const colors = [...colored.map(({ color }) => color), ...hiddenColors(this.#design.colors, this.#traced)];
    this.#design = { ...this.#design, colors: mergeSameColors(colors) };
  }

  #renumbered(recorded: RecordedColors): RecordedColors {
    return recorded.map((color) => ({
      ...color,
      strips: color.strips.map(([g, s]) => [g, defined(this.#numbers[g]?.[s], 'strip')]),
    }));
  }

  #colorsFrom(recorded: RecordedColors): readonly ColorGroup[] {
    return this.#renumbered(recorded).map(({ hex, strips }, i) => ({
      id: colorGroupId(`painted${i}`),
      color: defined(hexColor(hex), 'color'),
      strips: strips.map(([g, s]) => {
        const group = defined(this.#traced[g], 'group');
        return strandsOf(defined(group.strips[s], 'strip'), group);
      }),
    }));
  }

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
    this.#design = { ...this.#design, colors: [] };
    this.#isEdited = true;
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
    const replay = new PaintReplay(`${file} ${name}`, corpusText(defined(design, 'design')));
    steps.forEach((step, i) => {
      replay.step(step, `step ${i}`);
    });
  });
});

describe('recolorStrips', () => {
  const { design, storedStrands } = openStored(corpusText('starter/hexagons'));
  const traced = traceAll(design, storedStrands);
  const [group] = traced;
  if (!group) throw new Error('No group');
  const [a = []] = group.strips.map((strip) => strandsOf(strip, group));
  const color = (id: string, hex: string, strips: ColorGroup['strips']): ColorGroup => ({
    id: colorGroupId(id),
    color: defined(hexColor(hex), 'color'),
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

  test('strands that are not there any more are skipped', () => {
    const gone = [{ tile: tileId('nowhere'), strand: strandIndex(0) }];
    expect(recolorStrips([color('first', '#F00', [gone])], traced)).toEqual([]);
  });
});
