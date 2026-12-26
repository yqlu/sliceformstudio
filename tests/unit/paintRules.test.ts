// Which color a strip gets after a painted design was edited. The rules and this table are in docs/paint-rules.md.
import { describe, expect, test } from 'vitest';
import {
  colorGroupId,
  defined,
  degrees,
  type EdgeIndex,
  edgeIndex,
  type HexColor,
  type TileDefId,
  type TileId,
} from '../../src/core/brand.ts';
import type { Command } from '../../src/core/commands/command.ts';
import { executeAll } from '../../src/core/commands/execute.ts';
import type { Point } from '../../src/core/geometry/space.ts';
import { translation } from '../../src/core/geometry/space.ts';
import { changeColor } from '../../src/core/model/colors.ts';
import { type Design, EMPTY_DESIGN } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import type { Motif } from '../../src/core/model/tile.ts';
import { paintStrip } from '../../src/core/trace/paint.ts';
import { settleColors } from '../../src/core/trace/settleColors.ts';
import { traceDesign } from '../../src/core/trace/traceDesign.ts';
import { regularTileDef } from '../../src/core/typed/newTileDef.ts';
import { mustRun } from '../support/commands.ts';
import { idSource } from '../support/compare.ts';
import { cropCommands, cropped, uncropped } from '../support/crops.ts';
import { strandsOn } from '../support/drawn.ts';
import { BLUE, clickStrip, RED, shownStrips } from '../support/paint.ts';
import { expectSameAfterSaving } from '../support/savedFile.ts';

const newId = idSource('new');

/** Strands of a custom motif from one edge to another, straight or through control points. */
const lines = (
  sides: number,
  pairs: readonly (readonly [from: number, to: number])[],
  controlPoints: readonly Point<'edge'>[] = [],
  offset = 0,
): Motif => ({
  kind: 'custom',
  templates: pairs.map(([from, to]) => ({
    edges: {
      kind: 'manual',
      pairs: [{ start: edgeIndex(from, sides), end: edgeIndex(to, sides), flipped: false }],
    },
    startOffset: offset,
    endOffset: -offset,
    symmetry: 'none',
    controlPoints,
  })),
});

const star = (depth: number, angle = 45): Motif => ({ kind: 'star', depth, angle: degrees(angle) });

const withBoth = (one: Motif, other: Motif): Motif => ({
  kind: 'custom',
  templates: [one, other].flatMap((motif) => (motif.kind === 'custom' ? motif.templates : [])),
});

/** In a regular square, edge 0 points left, and the others follow clockwise. */
const SIDE = { bottom: 0, left: 1, top: 2, right: 3 } as const;
type Side = keyof typeof SIDE;
const edge = (side: Side): EdgeIndex => edgeIndex(SIDE[side], 4);

/** A design of square tiles with names. */
class Tiles {
  readonly design: Design;
  readonly #names: ReadonlyMap<string, TileId>;
  constructor(design: Design = EMPTY_DESIGN, names: ReadonlyMap<string, TileId> = new Map()) {
    this.design = design;
    this.#names = names;
  }

  /** A definition for each motif. */
  static with(...motifs: readonly Motif[]): Tiles {
    let design = EMPTY_DESIGN;
    for (const motif of motifs) {
      const def = regularTileDef(4, newId);
      if (!def.ok) throw new Error('Refused');
      design = mustRun(design, { kind: 'addTileDef', def: { ...def.value, motif } }, newId);
    }
    return new Tiles(design);
  }

  #def = (which: number): TileDefId => defined(this.design.palette[which], 'definition').id;
  id = (name: string): TileId => defined(this.#names.get(name), `tile ${name}`);
  group = (name: string) => indexDesign(this.design).tile(this.id(name)).group.id;
  changed = (design: Design): Tiles => new Tiles(design, this.#names);

  place(name: string, x = 0, def = 0): Tiles {
    const at = translation<'group', 'canvas'>(x, 0);
    const design = mustRun(this.design, { kind: 'placeTile', def: this.#def(def), at }, newId);
    return this.#named(name, design);
  }
  /** Puts a new tile at a side of another one. */
  add(name: string, to: string, side: Side, def = 0): Tiles {
    const other = { bottom: 'top', top: 'bottom', left: 'right', right: 'left' } as const;
    const fixed = { tile: this.id(to), edge: edge(side) };
    const moving = { def: this.#def(def), edge: edge(other[side]) };
    return this.#named(name, mustRun(this.design, { kind: 'joinEdges', fixed, moving }, newId));
  }
  #named(name: string, design: Design): Tiles {
    const before = new Set(this.design.groups.flatMap(({ tiles }) => tiles.map(({ id }) => id)));
    const added = design.groups
      .flatMap(({ tiles }) => tiles.map(({ id }) => id))
      .find((id) => !before.has(id));
    return new Tiles(design, new Map([...this.#names, [name, defined(added, 'new tile')]]));
  }

  /** The right side of one tile and the left side of another. */
  join(left: string, right: string): Tiles {
    const fixed = { tile: this.id(left), edge: edge('right') };
    const moving = { tile: this.id(right), edge: edge('left') };
    return this.changed(mustRun(this.design, { kind: 'joinEdges', fixed, moving }, newId));
  }
  break(left: string): Tiles {
    const at = { tile: this.id(left), edge: edge('right') };
    return this.changed(mustRun(this.design, { kind: 'breakEdge', edge: at }, newId));
  }
  delete(name: string): Tiles {
    return this.changed(mustRun(this.design, { kind: 'deleteGroup', group: this.group(name) }, newId));
  }
  motif(motif: Motif, def = 0): Tiles {
    const motifs = [{ def: this.#def(def), motif }];
    return this.changed(mustRun(this.design, { kind: 'setMotifs', motifs }, newId));
  }
  /** To all four corners of these tiles, whichever group they are in. */
  crop(...names: readonly string[]): Tiles {
    const corners = names.flatMap((name) =>
      [0, 1, 2, 3].map((vertex) => ({ kind: 'vertex', tile: this.id(name), vertex }) as const),
    );
    return this.#cropped(cropped(this.design, corners));
  }
  uncrop(): Tiles {
    return this.#cropped(uncropped(this.design));
  }
  #cropped(goal: Design): Tiles {
    return this.changed(
      cropCommands(goal).reduce((now, command) => mustRun(now, command, newId), this.design),
    );
  }

  /** Paints the strip that has this strand of a tile, or the only piece of it that a crop leaves. */
  paint(name: string, color: HexColor | null, strand = 0): Tiles {
    const tile = this.id(name);
    const found = shownStrips(this.design).filter(({ strands }) =>
      strands.some((one) => one.tile === tile && one.strand === strand),
    );
    expect(found).toHaveLength(1);
    return this.changed(clickStrip(this.design, defined(found[0], 'strip'), color, newId));
  }

  /** Each strip with its color, such as "a0 b0: red". */
  get strips(): readonly string[] {
    const nameOf = new Map([...this.#names].map(([name, id]) => [id, name]));
    const colors = new Map([
      [RED, 'red'],
      [BLUE, 'blue'],
    ]);
    return shownStrips(this.design)
      .map(({ strands, color }) => {
        const names = strands.map(({ tile, strand }) => `${nameOf.get(tile) ?? 'copy'}${strand}`).sort();
        return `${[...new Set(names)].join(' ')}: ${color ? colors.get(color) : 'none'}`;
      })
      .sort();
  }
  /** Those with strand 0 of a tile. The others only cross them, because a piece that no slit holds would be no strip. */
  get mainStrips(): readonly string[] {
    return this.strips.filter((strip) => /[a-z]0/.test(strip));
  }
}

const ZIGZAG = [0.2, 0.4, 0.6, 0.8].map((y, i) => ({ x: i % 2 === 0 ? 0.4 : -0.4, y }));
/** Strand 0 runs from left to right. */
const ACROSS = lines(4, [[SIDE.left, SIDE.right]]);
/** And strand 1 from top to bottom. */
const CROSS = lines(4, [
  [SIDE.left, SIDE.right],
  [SIDE.top, SIDE.bottom],
]);

/** Tiles side by side, "abc", with one strip through all of them. */
function row(names: string, tiles: Tiles = Tiles.with(ACROSS), x = 0): Tiles {
  const [first = '', ...others] = names;
  let last = first;
  let made = tiles.place(first, x);
  for (const name of others) {
    made = made.add(name, last, 'right');
    last = name;
  }
  return made;
}
/** Two rows apart from each other, each with its color. */
const rows = (
  one: string,
  color: HexColor | null,
  two: string,
  other: HexColor | null,
  motif = ACROSS,
): Tiles =>
  row(two, row(one, Tiles.with(motif)), 1000)
    .paint(one[0] ?? '', color)
    .paint(two[0] ?? '', other);

/** With ids that can't be taken for the colors themselves. */
const saved = ({ design }: Tiles) =>
  expectSameAfterSaving({
    ...design,
    colors: design.colors.map((color, i) => ({ ...color, id: colorGroupId(`own ${i}`) })),
  });

describe('joining and breaking', () => {
  test('both pieces of a red strip are red, and so is the one that they become again', () => {
    const red = row('abcd').paint('a', RED);
    expect(red.strips).toEqual(['a0 b0 c0 d0: red']);
    const broken = red.break('b');
    expect(broken.strips).toEqual(['a0 b0: red', 'c0 d0: red']);
    expect(broken.join('b', 'c').strips).toEqual(red.strips);
  });

  test('the longer strip gives the new one its color, and breaking that again doesn’t bring the other back', () => {
    for (const joined of [
      rows('abc', RED, 'de', BLUE).join('c', 'd'),
      rows('de', BLUE, 'abc', RED).join('e', 'a'),
    ]) {
      expect(joined.strips).toEqual(['a0 b0 c0 d0 e0: red']);
    }
    const joined = rows('abc', RED, 'de', BLUE).join('c', 'd');
    expect(joined.design.colors).toHaveLength(1);
    expect(joined.break('c').strips).toEqual(['a0 b0 c0: red', 'd0 e0: red']);
  });

  test('length counts in px, and not in tiles', () => {
    // From side to side takes longer than straight on through two tiles.
    const detour = lines(4, [[SIDE.left, SIDE.right]], ZIGZAG);
    const start = Tiles.with(ACROSS, detour).place('a', 0, 1).place('b', 500).add('c', 'b', 'right');
    const joined = start.paint('a', RED).paint('b', BLUE).join('a', 'b');
    expect(joined.strips).toEqual(['a0 b0 c0: red']);
  });

  test('of two that are equally long, the color higher in the list wins, on whichever side it is', () => {
    expect(rows('ab', RED, 'cd', BLUE).join('b', 'c').strips).toEqual(['a0 b0 c0 d0: red']);
    expect(rows('ab', RED, 'cd', BLUE).join('d', 'a').strips).toEqual(['a0 b0 c0 d0: red']);
    expect(rows('ab', BLUE, 'cd', RED).join('b', 'c').strips).toEqual(['a0 b0 c0 d0: blue']);
    const half = row('abcd').paint('a', RED).break('b').paint('c', BLUE);
    expect(half.strips).toEqual(['a0 b0: red', 'c0 d0: blue']);
    expect(half.join('b', 'c').strips).toEqual(['a0 b0 c0 d0: red']);
  });

  test('any paint wins over none, and then stays on both pieces', () => {
    const joined = rows('abcde', null, 'f', RED).join('e', 'f');
    expect(joined.strips).toEqual(['a0 b0 c0 d0 e0 f0: red']);
    expect(joined.break('e').strips).toEqual(['a0 b0 c0 d0 e0: red', 'f0: red']);
  });
});

describe('tiles', () => {
  test('that are added to a red strip are red there, and unpainted elsewhere', () => {
    const start = row('ab', Tiles.with(CROSS)).paint('a', RED);
    expect(start.add('c', 'b', 'right').strips).toEqual([
      'a0 b0 c0: red',
      'a1: none',
      'b1: none',
      'c1: none',
    ]);
  });

  test('that connect a red and a blue strip make one in the color of the longer one', () => {
    const start = rows('abc', RED, 'de', BLUE).add('f', 'c', 'right');
    expect(start.strips).toEqual(['a0 b0 c0 f0: red', 'd0 e0: blue']);
    expect(start.join('f', 'd').strips).toEqual(['a0 b0 c0 d0 e0 f0: red']);
  });

  test('that take the place of others make the strip whole again', () => {
    const start = row('abc', Tiles.with(CROSS)).paint('a', RED).paint('b', BLUE, 1);
    const without = start.break('a').break('b').delete('b');
    expect(without.strips).toEqual(['a0: red', 'a1: none', 'c0: red', 'c1: none']);
    const again = without.add('d', 'a', 'right').join('d', 'c');
    expect(again.strips).toEqual(['a0 c0 d0: red', 'a1: none', 'c1: none', 'd1: none']);
  });

  test('keep their colors when they are moved, turned or copied', () => {
    const start = row('ab', Tiles.with(CROSS)).paint('a', RED).paint('b', BLUE, 1);
    const group = start.group('a');
    const quarter = { a: 0, b: 1, c: -1, d: 0, e: 30, f: 40 } as const;
    const toCanvas = { ...translation<'group', 'canvas'>(0, 0), ...quarter };
    const turned = start.changed(mustRun(start.design, { kind: 'transformGroup', group, toCanvas }, newId));
    expect(turned.strips).toEqual(start.strips);
    expect(turned.design.colors).toBe(start.design.colors);
    const copied = start.changed(mustRun(start.design, { kind: 'copyGroup', group }, newId));
    const copies = ['copy0: red', 'copy1: blue', 'copy1: none'];
    expect(copied.strips).toEqual([...start.strips, ...copies].sort());
    saved(copied);
  });
});

describe('a motif', () => {
  const OCTAGON = 8;
  /** An octagon with every second strand red and one of the others blue. */
  function octagon(motif: Motif): Tiles {
    const def = regularTileDef(OCTAGON, newId);
    if (!def.ok) throw new Error('Refused');
    const design = mustRun(EMPTY_DESIGN, { kind: 'addTileDef', def: { ...def.value, motif } }, newId);
    let tiles = new Tiles(design).place('a');
    for (const strand of [0, 2, 4, 6]) tiles = tiles.paint('a', RED, strand);
    return tiles.paint('a', BLUE, 3);
  }
  /** The two edges that each painted strand connects. */
  const connected = ({ design, id }: Tiles) => {
    const strands = shownStrips(design).flatMap(({ group, strip, color }) =>
      strip.path.map(({ strand }) => ({
        strand: defined(group.strands.get(id('a'))?.[strand.strand], 'strand'),
        color,
      })),
    );
    return strands
      .flatMap(({ strand, color }) =>
        color ? [`${[strand.start.edge, strand.end.edge].sort().join('-')} ${color}`] : [],
      )
      .sort();
  };
  const everySecond = (controlPoints: readonly Point<'edge'>[]): Motif => ({
    kind: 'custom',
    templates: [
      {
        edges: { kind: 'every', interval: 1, start: edgeIndex(0, OCTAGON), span: 2 },
        startOffset: 0,
        endOffset: 0,
        symmetry: 'none',
        controlPoints,
      },
    ],
  });

  test.each<[string, Motif]>([
    ['another angle', star(2, 60)],
    ['a rosette of the same depth', { kind: 'rosette', depth: 2, angle: degrees(50) }],
    ['a custom motif', everySecond([])],
    [
      'a custom motif with control points',
      everySecond([
        { x: 0.1, y: 0.4 },
        { x: -0.1, y: 0.6 },
      ]),
    ],
  ])('that connects the same edges keeps the colors: %s', (_, motif) => {
    const start = octagon(star(2));
    expect(connected(start)).toHaveLength(5);
    const changed = start.motif(motif);
    expect(connected(changed)).toEqual(connected(start));
    expect(connected(changed.motif(star(2)))).toEqual(connected(start));
    saved(changed);
  });

  test('control points can be added and moved', () => {
    const start = octagon(everySecond([{ x: 0, y: 0.2 }]));
    const more = everySecond([
      { x: 0.1, y: 0.3 },
      { x: 0, y: 0.5 },
      { x: 0.2, y: 0.4 },
    ]);
    expect(connected(start.motif(more))).toEqual(connected(start));
  });

  test('that connects other edges is unpainted, unless its strands go on in painted strips', () => {
    expect(connected(octagon(star(2)).motif(star(3, 70)))).toEqual([]);
    const up = lines(4, [[SIDE.top, SIDE.bottom]]);
    const start = Tiles.with(ACROSS, ACROSS).place('a').add('b', 'a', 'right', 1).paint('a', RED);
    const turned = start.motif(up, 1);
    expect(turned.strips).toEqual(['a0: red', 'b0: none']);
    expect(turned.motif(ACROSS, 1).strips).toEqual(['a0 b0: red']);
  });
});

describe('a crop', () => {
  /** A strip that goes up through "ab", over to the right in "bc", and down again through "cd". Only a and d can be seen. */
  function bow() {
    const up = lines(4, [
      [SIDE.top, SIDE.bottom],
      [SIDE.left, SIDE.right],
    ]);
    const corner = (side: 'left' | 'right') => {
      const crossing = lines(4, [[SIDE.bottom, SIDE.top]], [], side === 'right' ? 0.3 : -0.3);
      return withBoth(lines(4, [[SIDE.bottom, SIDE[side]]]), crossing);
    };
    return Tiles.with(up, corner('right'), corner('left'))
      .place('a')
      .add('b', 'a', 'top', 1)
      .add('c', 'b', 'right', 2)
      .add('d', 'c', 'bottom');
  }

  test('cuts a strip into several that can have different colors', () => {
    const tiles = bow();
    const red = tiles.paint('a', RED);
    expect(red.mainStrips).toEqual(['a0 b0 c0 d0: red']);
    const cropped = red.crop('a', 'd');
    expect(cropped.mainStrips).toEqual(['a0: red', 'd0: red']);
    expect(cropped.uncrop().mainStrips).toEqual(red.mainStrips);
    expect(cropped.paint('d', BLUE).mainStrips).toEqual(['a0: red', 'd0: blue']);
    saved(cropped.paint('d', BLUE));
  });

  test('comes off, and only the pieces that could be seen count', () => {
    const tiles = bow();
    const cropped = tiles.paint('a', RED).crop('a', 'd');
    // More than half of the strip is hidden and still red.
    expect(cropped.paint('a', BLUE).paint('d', BLUE).uncrop().mainStrips).toEqual(['a0 b0 c0 d0: blue']);
    expect(cropped.paint('a', null).paint('d', BLUE).uncrop().mainStrips).toEqual(['a0 b0 c0 d0: blue']);
    // As long as each other, and red is first in the list.
    expect(cropped.paint('a', BLUE).uncrop().mainStrips).toEqual(['a0 b0 c0 d0: red']);
  });

  test('keeps what it hides out of reach. That counts only if nothing else is painted', () => {
    const tiles = bow();
    const cropped = tiles.paint('a', RED).crop('a', 'd');
    const erased = cropped.paint('a', null).paint('d', null);
    expect(erased.mainStrips).toEqual(['a0: none', 'd0: none']);
    expect(erased.uncrop().mainStrips).toEqual(['a0 b0 c0 d0: red']);
    saved(erased);
    // Another crop, which shows only what the first one hid.
    const moved = cropped.paint('a', BLUE).paint('d', BLUE).crop('b', 'c');
    expect(moved.mainStrips).toEqual(['b0 c0: red']);
    expect(moved.crop('a', 'd').mainStrips).toEqual(['a0: blue', 'd0: blue']);
    saved(moved);
  });

  test('on an unpainted strip leaves the hidden part unpainted until it comes off', () => {
    const tiles = bow();
    const cropped = tiles.crop('a', 'd').paint('a', RED);
    expect(cropped.mainStrips).toEqual(['a0: red', 'd0: none']);
    expect(cropped.crop('b', 'c').mainStrips).toEqual(['b0 c0: none']);
    expect(cropped.uncrop().mainStrips).toEqual(['a0 b0 c0 d0: red']);
  });
});

describe('an inferred tile', () => {
  const INFER: Motif = { kind: 'infer' };
  /** Stars around an inferred tile in the middle, "m", whose strands lead from each side to the next. */
  function between() {
    let tiles = Tiles.with(star(1, 60), INFER, star(1, 60)).place('m', 0, 1);
    for (const side of ['left', 'top', 'right', 'bottom'] as const) {
      tiles = tiles.add(side, 'm', side, side === 'right' ? 2 : 0);
    }
    return tiles;
  }
  /** The painted strands of the middle one, by the sides that they connect. */
  const painted = (tiles: Tiles): readonly string[] => {
    const id = tiles.id('m');
    const sideOf = (at: number | null) => Object.entries(SIDE).find(([, edge]) => edge === at)?.[0] ?? '';
    const { strands } = strandsOn(tiles.design, id);
    return tiles.design.colors
      .flatMap(({ strips }) => strips.flat())
      .filter(({ tile }) => tile === id)
      .map(({ strand }) => {
        const { start, end } = defined(strands[strand], 'strand');
        return [sideOf(start.edge), sideOf(end.edge)].sort().join('-');
      })
      .sort();
  };

  test('keeps the color of strands between the same edges when the tiles next to it get another motif', () => {
    const start = between().paint('m', RED, 0).paint('m', RED, 1);
    const [one, other] = painted(start);
    expect(new Set([one, other]).size).toBe(2);
    const flatter = start.motif(star(1, 50)).motif(star(1, 50), 2);
    expect(strandsOn(flatter.design, flatter.id('m')).strands).not.toEqual(
      strandsOn(start.design, start.id('m')).strands,
    );
    expect(painted(flatter)).toEqual([one, other]);
    saved(flatter);
  });

  test('gets other strands when a tile next to it goes, and strips decide about those', () => {
    const all = [0, 1, 2, 3].reduce((tiles, strand) => tiles.paint('m', RED, strand), between());
    expect(painted(all)).toEqual(['bottom-left', 'bottom-right', 'left-top', 'right-top']);
    // The new one, from the bottom to the top, joins two red strips.
    const without = all.motif({ kind: 'none' }, 2);
    expect(painted(without)).toEqual(['bottom-left', 'bottom-top', 'left-top']);
    // Two of them are new again. Each is joined to a strand of a star that has stayed red.
    expect(painted(without.motif(star(1, 60), 2))).toEqual(painted(all));

    const twoGone = without.motif({ kind: 'none' }, 0);
    expect(strandsOn(twoGone.design, twoGone.id('m')).strands).toEqual([]);
    expect(twoGone.design.colors).toEqual([]);
    const back = twoGone.motif(star(1, 60), 0).motif(star(1, 60), 2);
    expect(strandsOn(back.design, back.id('m')).strands).toHaveLength(4);
    expect(painted(back)).toEqual([]);
  });

  test('is the same over a link, also if that takes the place of a join in one edit', () => {
    const start = [0, 1, 2, 3].reduce((tiles, strand) => tiles.paint('m', RED, strand), between());
    const at = { tile: start.id('m'), edge: edge('right') };
    const partner = defined(indexDesign(start.design).partner(at), 'partner').edge;
    // Only the beginning and the end of an edit count.
    const both: readonly Command[] = [
      { kind: 'breakEdge', edge: at },
      { kind: 'linkEdges', link: { a: at, b: partner } },
    ];
    const linked = executeAll(start.design, both, newId);
    if (!linked.ok) throw new Error(linked.error.kind);
    expect(linked.value.groups).toHaveLength(2);
    expect(start.changed(linked.value).strips).toEqual(start.strips);
    expect(painted(start.changed(linked.value))).toEqual(painted(start));
  });
});

describe('several commands in one edit', () => {
  test('a tile that gets an inferred motif keeps the colors of strands between the same edges', () => {
    // The strand of the middle tile runs beside those of the others, so it is a strip of its own.
    const star: Motif = { kind: 'star', depth: 1, angle: degrees(60) };
    const beside = lines(4, [[SIDE.left, SIDE.top]], [], 0.2);
    const sides = ['left', 'top', 'right', 'bottom'] as const;
    let start = Tiles.with(star, beside).place('b', 0, 1);
    for (const side of sides) start = start.add(side, 'b', side);
    start = start.paint('b', RED);
    expect(start.strips.filter((strip) => !strip.endsWith('none'))).toEqual(['b0: red']);
    const { def } = indexDesign(start.design).tile(start.id('b'));
    const motifs = [{ def: def.id, motif: { kind: 'infer' } as const }];
    const { strips } = start.changed(mustRun(start.design, { kind: 'setMotifs', motifs }, newId));
    expect(strips.filter((strip) => /^b\d/.test(strip))).toHaveLength(4);
    const red = strips.filter((strip) => strip.endsWith('red'));
    expect(red).toHaveLength(1);
    expect(red[0]).toMatch(/^b\d left\d top\d: red$/);
  });

  test('painting and taking the crop off gives the same as one after the other', () => {
    const start = row('abc', Tiles.with(CROSS)).paint('a', RED);
    const cropped = start.crop('a');
    const strip = shownStrips(cropped.design).find(({ color }) => color === RED);
    const ref = { group: defined(strip, 'strip').group.group, strip: defined(strip, 'strip').strip.index };
    const colors = paintStrip(cropped.design.colors, traceDesign(cropped.design), ref, { color: BLUE });
    const both: readonly Command[] = [
      { kind: 'setColors', colors },
      ...cropCommands(uncropped(cropped.design)),
    ];
    const result = executeAll(cropped.design, both, newId);
    if (!result.ok) throw new Error(result.error.kind);
    expect(start.changed(result.value).mainStrips).toEqual(['a0 b0 c0: blue']);
  });
});

test('painting keeps the place of a color that is only on hidden strips', () => {
  const start = row('e', rows('ab', RED, 'cd', BLUE, CROSS), 2000);
  const cropped = start.crop('c');
  expect(cropped.mainStrips).toEqual(['c0: blue']);
  expect(
    cropped
      .paint('c', null)
      .paint('c', BLUE)
      .design.colors.map(({ color }) => color),
  ).toEqual([RED, BLUE]);
});

test('a painted design can be edited even if its strips can’t be worked out', () => {
  const { design } = rows('ab', RED, 'cd', BLUE);
  const { extension: _, ...others } = design.settings;
  const settings = {
    ...others,
    get extension(): number {
      throw new Error('on purpose');
    },
  };
  const broken = { ...design, settings };
  expect(() => traceDesign(broken)).toThrow('on purpose');
  expect(settleColors(broken).colors).toEqual(design.colors);
});

test('a color that is taken off the list is on no strip any more, also not where a crop hides it', () => {
  const start = rows('ab', RED, 'cd', BLUE, CROSS);
  const cropped = start.crop('a');
  expect(cropped.mainStrips).toEqual(['a0: red']);
  const colors = cropped.design.colors.filter(({ color }) => color !== BLUE);
  const without = cropped.changed(mustRun(cropped.design, { kind: 'setColors', colors }, newId));
  expect(without.uncrop().mainStrips).toEqual(['a0 b0: red', 'c0 d0: none']);
});

test('an edit that changes nothing gives the same design, also with a crop', () => {
  const start = rows('ab', RED, 'cd', BLUE, CROSS);
  const { design, group } = start.crop('a');
  expect(design.colors.flatMap(({ strips }) => strips)).toHaveLength(3);
  expect(mustRun(design, { kind: 'setColors', colors: structuredClone(design.colors) }, newId)).toBe(design);
  expect(mustRun(design, { kind: 'bringToFront', group: group('a') }, newId).colors).toBe(design.colors);
});

test('a color that becomes the same as another one is on the strips of both', () => {
  const { design, changed } = rows('ab', RED, 'cd', BLUE);
  const colors = changeColor(design.colors, BLUE, RED);
  expect(changed(mustRun(design, { kind: 'setColors', colors }, newId)).strips).toEqual([
    'a0 b0: red',
    'c0 d0: red',
  ]);
});
