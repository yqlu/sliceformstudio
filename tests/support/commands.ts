import { expect } from 'vitest';
import {
  defined,
  degrees,
  edgeIndex,
  err,
  type GroupId,
  ok,
  type Result,
  type TileDefId,
  type TileId,
} from '../../src/core/brand.ts';
import type { Command, CommandError } from '../../src/core/commands/command.ts';
import { sameEdge } from '../../src/core/commands/edges.ts';
import { execute } from '../../src/core/commands/execute.ts';
import { bestFit } from '../../src/core/geometry/fit.ts';
import { sortedBy } from '../../src/core/geometry/numeric.ts';
import {
  type Affine,
  apply,
  compose,
  identity,
  invert,
  rotation,
  type Space,
} from '../../src/core/geometry/space.ts';
import { distance } from '../../src/core/geometry/vector.ts';
import { type Design, type EdgeRef, EMPTY_DESIGN, type Join } from '../../src/core/model/design.ts';
import { type DesignIndex, indexDesign, type PlacedTile } from '../../src/core/model/designIndex.ts';
import { shapeEdges, shapeVertices } from '../../src/core/model/shape.ts';
import type { Surface } from '../../src/core/model/surface.ts';
import { isDrawn, type Motif } from '../../src/core/model/tile.ts';
import { uprightTurn } from '../../src/core/model/upright.ts';
import { validateDesign } from '../../src/core/model/validate.ts';
import type { StrandTable } from '../../src/core/pattern/strandsIn.ts';
import { tilesOn } from '../../src/core/trace/surfaceTiles.ts';
import { typedTileDef } from '../../src/core/typed/newTileDef.ts';
import { expectAffine, expectPoint, expectSame, idSource, openExactText, openText } from './compare.ts';
import { generateStrands } from './drawn.ts';
import {
  corpusText,
  type RecordedAffine,
  type RecordedGroup,
  type RecordedStrip,
  recordedScenario,
  type XY,
} from './recordings.ts';

// The shape of what tests/recorder/scenarios/joins.ts, breaks.ts, copies.ts and non-planar.ts saved, see recordings.ts.

export type EdgeAt = readonly [group: number, tile: number, edge: number];

type Action =
  | { readonly kind: 'addDefinition'; readonly lengths: string; readonly angles: string }
  | {
      readonly kind: 'setMotif';
      readonly polygonID: number;
      readonly motif: 'Infer' | 'Star';
      readonly params?: XY;
    }
  | { readonly kind: 'copyDefinition' | 'deleteDefinition' | 'place'; readonly polygonID: number }
  | { readonly kind: 'moveGroup' | 'copyGroup' | 'deleteGroup'; readonly group: number }
  | { readonly kind: 'rotateGroup'; readonly vertex: EdgeAt }
  | { readonly kind: 'clickEdges'; readonly edges: readonly EdgeAt[] }
  | { readonly kind: 'clickWithMouse'; readonly edge: EdgeAt }
  | { readonly kind: 'dragEdge'; readonly from: EdgeAt; readonly onto: EdgeAt }
  | { readonly kind: 'clearCanvas' | 'zoom' | 'trace' | 'saveAndOpen' }
  | { readonly kind: 'setSwitch'; readonly name: string; readonly on: boolean };

export interface RecordedStep {
  readonly action: Action;
  readonly message?: string;
  readonly threw?: string;
  readonly groups?: readonly RecordedGroup[];
  readonly added?: { readonly polygonID: number; readonly vertices: readonly (readonly number[])[] };
  readonly palette?: readonly { readonly polygonID: number }[];
  readonly actedOn?: EdgeAt;
  readonly slfm?: string;
  readonly savedAs?: string;
  /** For each group. null when strip view didn't open. */
  readonly strips?: readonly (readonly RecordedStrip[])[] | null;
}
export interface RecordedCase {
  readonly name: string;
  readonly start: string;
  readonly steps: readonly RecordedStep[];
}
export interface GroupScenario {
  readonly files: Readonly<Record<string, string>>;
  readonly cases: readonly RecordedCase[];
}

export const groupScenario = (name: 'joins' | 'breaks' | 'copies' | 'non-planar'): GroupScenario =>
  recordedScenario<GroupScenario>(name);

/** px. The legacy app rounds matrices to 6 decimals at every join, which moves far corners by up to 5e-5 px. */
const POSITION_TOLERANCE = 1e-4;
/** px. Recognizing the shapes of Rampart moves its corners by up to 0.0096 px. */
const RECOGNIZED_TOLERANCE = 0.01;

/** For designs with exact shapes. */
interface Recognized {
  /** From the frame of the exact shape to that of the shape in the file, for each definition that has another one. */
  readonly toFile: ReadonlyMap<TileDefId, Affine<'tile', 'tile'>>;
  /** px */
  readonly tolerance: number;
}

const affineFrom = <A extends Space, B extends Space>([a, b, c, d, e, f]: RecordedAffine): Affine<A, B> => ({
  a,
  b,
  c,
  d,
  e,
  f,
});

export function edgeAt(design: Design, [g, t, e]: EdgeAt): EdgeRef {
  const tile = tileAt(design, g, t);
  return { tile: tile.id, edge: edgeIndex(e, shapeEdges(tile.def.shape).length) };
}
export const groupAt = (design: Design, g: number): GroupId => defined(design.groups[g], `group ${g}`).id;
export const tileAt = (design: Design, g: number, t: number): PlacedTile =>
  defined(indexDesign(design).tiles(groupAt(design, g))[t], `tile ${t}`);

/** Runs a command and checks what must hold after any command. */
export function run(design: Design, command: Command, newId: () => string): Result<Design, CommandError> {
  const result = execute(design, command, newId);
  if (result.ok) expect(validateDesign(result.value), command.kind).toEqual([]);
  return result;
}
export function mustRun(design: Design, command: Command, newId: () => string): Design {
  const result = run(design, command, newId);
  if (!result.ok) throw new Error(`${command.kind} was refused: ${result.error.kind}`);
  return result.value;
}

/**
 * The joins and links of a group and of all that is linked to it: [tile, edge], [tile, edge], whether it is a join, with the
 * lower tile first, in a fixed order. Tiles have their place in `tiles`.
 */
export function joinList(
  design: Design,
  group: GroupId,
  tiles: readonly TileId[] = tilesOn(indexDesign(design), indexDesign(design).surface(group)).map(
    ({ id }) => id,
  ),
): readonly string[] {
  const index = indexDesign(design);
  const surface = index.surface(group);
  const name = (join: Join, isJoin: boolean) => {
    const ends = [join.a, join.b].map(({ tile, edge }): XY => [tiles.indexOf(tile), edge]);
    ends.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    return JSON.stringify([...ends, isJoin]);
  };
  const links = new Set(surface.groups.flatMap((group) => index.links(group)));
  return [
    ...surface.groups.flatMap((group) => index.joins(group)).map((join) => name(join, true)),
    ...[...links].map((link) => name(link, false)),
  ].sort();
}

/** In the legacy app, linking two groups made one of them. The first group of a surface has its place in the list. */
export function surfacesInOrder(design: Design): readonly Surface[] {
  const place = ({ groups: [first] }: Surface) => design.groups.findIndex(({ id }) => id === first);
  return indexDesign(design).surfaces.toSorted((a, b) => place(a) - place(b));
}

const placeOf = ({ transform, tiles }: RecordedGroup, t: number): Affine<'tile', 'canvas'> =>
  compose(
    affineFrom<'group', 'canvas'>(transform),
    affineFrom<'tile', 'group'>(defined(tiles[t], 'tile').transform),
  );

/**
 * Same groups, tiles in the same place on the canvas and in the same order, and the same joins. If groups are linked, tiles can
 * be in another order. Returns the tiles of each group in the recorded one.
 */
export function expectGroups(
  design: Design,
  wanted: readonly RecordedGroup[],
  polygonIDs: ReadonlyMap<TileDefId, number>,
  where: string,
  { toFile, tolerance }: Recognized = { toFile: new Map(), tolerance: POSITION_TOLERANCE },
): readonly (readonly TileId[])[] {
  const index = indexDesign(design);
  const surfaces = surfacesInOrder(design);
  expectSame(surfaces.length, wanted.length, `${where} group count`);
  return wanted.map((group, g) => {
    const surface = defined(surfaces[g], 'surface');
    const placeFor = (t: number, { def }: PlacedTile) =>
      compose(placeOf(group, t), toFile.get(def.id) ?? identity());
    const all = surface.groups.flatMap((id) => index.tiles(id));
    const isAt = (tile: PlacedTile, t: number) => {
      const [here, there] = [index.toCanvas(tile), placeFor(t, tile)];
      const middle = { x: 0, y: 0 };
      return (
        distance(apply(here, middle), apply(there, middle)) < 1 && here.a * there.a + here.b * there.b > 0.99
      );
    };
    const tiles =
      surface.groups.length === 1
        ? all
        : group.tiles.map((_, t) =>
            defined(
              all.find((tile) => isAt(tile, t)),
              'tile in its place',
            ),
          );
    expect(
      tiles.map((tile) => polygonIDs.get(tile.def.id)),
      `${where} group ${g} tiles`,
    ).toEqual(group.tiles.map((tile) => tile.polygonID));
    tiles.forEach((mine, t) => {
      const place = placeFor(t, mine);
      shapeVertices(mine.def.shape).forEach((vertex, v) => {
        const { x, y } = apply(place, vertex);
        const at = `${where} group ${g} tile ${t} vertex ${v}`;
        expectPoint(apply(index.toCanvas(mine), vertex), [x, y], tolerance, at);
      });
    });
    const ids = tiles.map(({ id }) => id);
    expect(new Set(ids).size, `${where} group ${g} tiles`).toBe(all.length);
    expect(joinList(design, surface.groups[0], ids), `${where} group ${g} joins`).toEqual(
      group.joins.map(({ a, b, planar }) => JSON.stringify([a, b, planar])).sort(),
    );
    return ids;
  });
}

const REFUSALS: readonly (readonly [part: string, kind: CommandError['kind']])[] = [
  ['already connected', 'alreadyConnected'],
  ['different lengths', 'edgeLengthMismatch'],
  ['cannot delete a template tile', 'tileDefInUse'],
];

/**
 * Joins that the legacy app makes and that are refused now, by recorded case. Nothing may change then. The rest
 * of the case goes on from the file that the legacy app saved after it.
 */
const NOW_REFUSED: Readonly<
  Record<string, { readonly step: number; readonly error: CommandError['kind']; readonly why: string }>
> = {
  'onto a joined edge': {
    step: 1,
    error: 'edgeAlreadyJoined',
    why: 'It put the third square on top of the second one.',
  },
  'onto a joined edge, one group': {
    step: 5,
    error: 'edgeAlreadyJoined',
    why: 'It left the old partner pointing at the edge, so strip view did not open any more.',
  },
  'onto a joined edge, two groups': {
    step: 3,
    error: 'edgeAlreadyJoined',
    why: 'As above, with the first edge in another group.',
  },
  'lengths in non-planar mode': {
    step: 9,
    error: 'edgeLengthMismatch',
    why: 'It only compared lengths between groups, and these edges of 34.8 and 50 px are in one group.',
  },
};

/**
 * Steps that go another way now, by recorded case, because links are something else than joins. The rest of the case goes on
 * from the file that the legacy app saved after it, if there is one.
 */
const OTHERWISE_NOW: Readonly<Record<string, { readonly step: number; readonly why: string }>> = {
  'cylinder broken at the non-planar join': {
    step: 6,
    why: 'It cut a whole tile out of the ring. Now only the link goes, and nothing moves.',
  },
  'cylinder broken at the non-planar join, other side': { step: 6, why: 'As above.' },
  'cylinder broken at the non-planar join, with the mouse': { step: 7, why: 'As above.' },
  'Rampart broken at a non-planar join': { step: 0, why: 'As above.' },
  'non-planar switch in use': { step: 4, why: 'As above, with one join in all.' },
  'cylinder broken at a planar join': {
    step: 6,
    why: 'It cut one tile out of the ring at both of its edges. Now the row comes apart there, and stays linked at its ends.',
  },
  'two groups': {
    step: 5,
    why: 'It refused to join them, because linking had made one group of the two.',
  },
  'edges that already touch': {
    step: 4,
    why: 'It joined the edges in the copy, which were only linked in the original. Now a copy is like its original.',
  },
};

const isSaved = ({ action }: RecordedStep): boolean => action.kind === 'saveAndOpen';

/** Repeats a recorded case, comparing the groups after every step. */
export class CaseReplay {
  readonly #files: GroupScenario['files'];
  readonly #spec: RecordedCase;
  readonly #exact: boolean;
  readonly #newId = idSource('new');
  readonly #defs = new Map<number, TileDefId>();
  #design: Design = EMPTY_DESIGN;
  #stored: StrandTable = new Map();
  /** The tiles of each group in the recording. */
  #tiles: readonly (readonly TileId[])[] = [];
  #isLinking = false;
  #toFile: ReadonlyMap<TileDefId, Affine<'tile', 'tile'>> = new Map();

  /** `exact` opens files with exact positions, as the app does. */
  constructor(scenario: GroupScenario, spec: RecordedCase, exact = false) {
    this.#files = scenario.files;
    this.#spec = spec;
    this.#exact = exact;
    if (spec.start !== 'empty canvas') this.#open(scenario.files[spec.start] ?? corpusText(spec.start));
  }

  get design(): Design {
    return this.#design;
  }
  /** The tiles of each group, in the order of the recording. */
  get tiles(): readonly (readonly TileId[])[] {
    return this.#tiles;
  }
  /** Files list strands in another order than the generators do, and strip numbers depend on it. */
  get strands(): StrandTable {
    return new Map(
      this.#design.palette
        .filter(isDrawn)
        .map((def) => [def.id, this.#stored.get(def.id) ?? generateStrands(def)]),
    );
  }

  /** In a new window, joining moves tiles. */
  #open(text: string): void {
    this.#isLinking = false;
    const { design, storedStrands } = openText(text);
    this.#design = design;
    this.#stored = storedStrands;
    if (this.#exact) this.#recognize(text);
    this.#defs.clear();
    const file: { palette: { polygonID: number }[]; polylist: { tiles: unknown[] }[] } = JSON.parse(text);
    file.palette.forEach(({ polygonID }, i) => {
      this.#defs.set(polygonID, defined(this.#design.palette[i], 'definition').id);
    });
    // They get their ids in the order of the file.
    const ids = this.#design.groups.flatMap(({ tiles }) => tiles.map(({ id }) => id));
    const inOrder = sortedBy(ids, (id) => Number(/\d+$/.exec(id)?.[0]));
    this.#tiles = file.polylist
      .filter(({ tiles }) => tiles.length > 0)
      .map(({ tiles }) => inOrder.splice(0, tiles.length));
  }

  #recognize(text: string): void {
    const { palette } = this.#design;
    this.#design = openExactText(text);
    this.#toFile = new Map(
      this.#design.palette.map(({ id, shape }, i) => {
        const inFile = shapeVertices(defined(palette[i], 'definition').shape);
        return [id, bestFit<'tile', 'tile'>(shapeVertices(shape), inFile).place];
      }),
    );
  }

  /** `afterStep` can check more than the groups. */
  play(afterStep: (step: RecordedStep, where: string) => void = () => {}): void {
    const { name, steps } = this.#spec;
    for (const [i, step] of steps.entries()) {
      const where = `step ${i} (${step.action.kind})`;
      const refused = NOW_REFUSED[name];
      const isRefused = refused?.step === i;
      if (isRefused || OTHERWISE_NOW[name]?.step === i) {
        const result = this.#run(this.#commands(step));
        if (isRefused) expect(result, `${where}: ${refused.why}`).toEqual(err({ kind: refused.error }));
        const saved = steps.slice(i).find(isSaved);
        // What happens after a refusal is always recorded.
        if (!saved && !isRefused) return;
        this.#openSaved(defined(saved, 'file saved later'));
        return;
      }
      this.#step(step, where);
      afterStep(step, where);
    }
  }

  #run(commands: readonly Command[]): Result<Design, CommandError> {
    let result: Result<Design, CommandError> = ok(this.#design);
    for (const command of commands) {
      if (result.ok) result = run(result.value, command, this.#newId);
    }
    return result;
  }

  #openSaved({ slfm, savedAs }: RecordedStep): void {
    this.#open(defined(slfm ?? this.#files[savedAs ?? ''], 'saved file'));
  }

  #step(step: RecordedStep, where: string): void {
    const { action } = step;
    if (isSaved(step)) {
      // Opening files is tested elsewhere. Here it only matters that the next steps start from the file.
      this.#openSaved(step);
      return;
    }
    if (action.kind === 'setSwitch') {
      if (action.name === 'planar') this.#isLinking = !action.on;
      return;
    }
    const before = this.#design;
    const commands = this.#commands(step);
    const result = this.#run(commands);
    const refusal = REFUSALS.find(([part]) => step.message?.includes(part))?.[1] ?? null;
    expect(result.ok ? null : result.error.kind, `${where} refused`).toBe(refusal);
    if (result.ok) this.#design = result.value;
    this.#nameNewDefinition(step);
    if (step.threw !== undefined) {
      this.#expectOnlyLinkRemoved(before, commands[0], where);
    } else if (step.groups) {
      if (action.kind === 'copyGroup') this.#moveCopy(action.group, step, where);
      const ids = new Map([...this.#defs].map(([polygonID, def]) => [def, polygonID]));
      this.#tiles = expectGroups(this.#design, step.groups, ids, where, {
        toFile: this.#toFile,
        tolerance: this.#exact ? RECOGNIZED_TOLERANCE : POSITION_TOLERANCE,
      });
    } else {
      expect(this.#design.groups, `${where} groups`).toEqual(before.groups);
    }
  }

  #tile(g: number, t: number): PlacedTile {
    return indexDesign(this.#design).tile(defined(this.#tiles[g]?.[t], `tile ${t} of group ${g}`));
  }
  #edge([g, t, e]: EdgeAt): EdgeRef {
    const { id, def } = this.#tile(g, t);
    return { tile: id, edge: edgeIndex(e, shapeEdges(def.shape).length) };
  }
  /** With all that is linked to it. */
  #groups(g: number): readonly GroupId[] {
    return indexDesign(this.#design).surface(this.#tile(g, 0).group.id).groups;
  }

  #commands({ action, groups, actedOn }: RecordedStep): readonly Command[] {
    const defId = (polygonID: number) => defined(this.#defs.get(polygonID), `definition ${polygonID}`);
    /** To where the mouse left the group. How the mouse moves it is up to the editor. */
    const moved = (g: number) => this.#moveTo(g, defined(groups?.at(g), 'moved group'));
    const joined = (moving: EdgeAt, fixed: EdgeAt): Command =>
      this.#isLinking
        ? { kind: 'linkEdges', link: { a: this.#edge(fixed), b: this.#edge(moving) } }
        : { kind: 'joinEdges', fixed: this.#edge(fixed), moving: this.#edge(moving) };
    switch (action.kind) {
      case 'addDefinition': {
        const def = typedTileDef(action, this.#newId);
        if (!def.ok) throw new Error(`Refused: ${def.error.kind}`);
        return [{ kind: 'addTileDef', def: def.value }];
      }
      case 'setMotif': {
        const motif: Motif =
          action.motif === 'Infer'
            ? { kind: 'infer' }
            : { kind: 'star', angle: degrees(action.params?.[0] ?? 0), depth: action.params?.[1] ?? 0 };
        return [{ kind: 'setMotifs', motifs: [{ def: defId(action.polygonID), motif }] }];
      }
      case 'copyDefinition':
        return [{ kind: 'duplicateTileDef', def: defId(action.polygonID) }];
      case 'deleteDefinition':
        return [{ kind: 'deleteTileDef', def: defId(action.polygonID) }];
      case 'place': {
        const at = affineFrom<'group', 'canvas'>(defined(groups?.at(-1), 'placed group').transform);
        const def = indexDesign(this.#design).def(defId(action.polygonID));
        // The legacy app leaves it as it lies in the file, and here it is turned upright.
        const back = rotation<'group'>((def.turn ?? 0) - uprightTurn(def));
        return [{ kind: 'placeTile', def: def.id, at: compose(at, back) }];
      }
      case 'moveGroup':
        return moved(action.group);
      case 'rotateGroup':
        return moved(action.vertex[0]);
      case 'copyGroup':
        return [{ kind: 'copyGroup', group: this.#tile(action.group, 0).group.id }];
      case 'deleteGroup':
        return this.#groups(action.group).map((group) => ({ kind: 'deleteGroup', group }));
      case 'clickEdges': {
        const [first, second] = action.edges;
        if (!first) throw new Error('No edge was clicked');
        if (!second) return [{ kind: 'breakEdge', edge: this.#edge(first) }];
        // Clicking an edge twice only selects and deselects it.
        return first.join() === second.join() ? [] : [joined(first, second)];
      }
      case 'clickWithMouse':
        return [{ kind: 'breakEdge', edge: this.#edge(defined(actedOn, 'edge acted on')) }];
      case 'dragEdge':
        return [joined(action.from, action.onto)];
      case 'clearCanvas':
        return [{ kind: 'clearCanvas' }];
      default:
        return [];
    }
  }

  #nameNewDefinition({ action, added, palette, message }: RecordedStep): void {
    const last = this.#design.palette.at(-1);
    if (added && last) {
      this.#defs.set(added.polygonID, last.id);
      added.vertices.forEach(([x = Number.NaN, y = Number.NaN], v) => {
        expectPoint(defined(shapeVertices(last.shape)[v], 'vertex'), [x, y], 1e-6, `vertex ${v}`);
      });
    }
    if (!palette) return;
    if (action.kind === 'setMotif') {
      const changed = this.#defs.get(action.polygonID);
      this.#stored = new Map([...this.#stored].filter(([def]) => def !== changed));
    }
    if (action.kind === 'copyDefinition' && message === undefined && last) {
      this.#defs.set(defined(palette.at(-1), 'copied definition').polygonID, last.id);
    }
    expect(this.#design.palette.map((def) => def.id)).toEqual(
      palette.map(({ polygonID }) => this.#defs.get(polygonID)),
    );
  }

  /**
   * The legacy app moves a copy by 0.2 to 0.3 of its size on the screen, at random. Check our own steps, and
   * then put the copy where it was in the recording.
   */
  #moveCopy(original: number, { groups }: RecordedStep, where: string): void {
    const own = this.#groups(original);
    const { groups: all } = this.#design;
    const copies = all.slice(-own.length);
    // The one that was copied comes last, and all others in the order of the list.
    const named = this.#tile(original, 0).group.id;
    const others = all.filter(({ id }) => own.includes(id) && id !== named);
    const originals = [...others.map(({ id }) => id), named];
    const copyOf = new Map<TileId, TileId>();
    originals.forEach((id, i) => {
      const [from, to] = [id, defined(copies[i], 'copy').id].map((group) =>
        this.#design.groups.findIndex((one) => one.id === group),
      );
      expectCopySteps(this.#design, defined(from, 'group'), defined(to, 'group'), 1, where);
      const tiles = indexDesign(this.#design).tiles(id);
      tiles.forEach((tile, t) => {
        copyOf.set(tile.id, defined(copies[i]?.tiles[t], 'copied tile').id);
      });
    });
    const last = this.#tiles.length;
    this.#tiles = [
      ...this.#tiles,
      defined(this.#tiles[original], 'group').map((tile) => defined(copyOf.get(tile), 'copy')),
    ];
    const result = this.#run(this.#moveTo(last, defined(groups?.[last], 'copied group')));
    if (!result.ok) throw new Error('A copy could not be moved');
    this.#design = result.value;
  }

  #moveTo(g: number, recorded: RecordedGroup): readonly Command[] {
    const index = indexDesign(this.#design);
    const first = this.#tile(g, 0);
    const place = compose(placeOf(recorded, 0), this.#toFile.get(first.def.id) ?? identity());
    return this.#groups(g).map((group) => {
      const inGroup = compose(invert(index.toCanvas(first)), index.group(group).toCanvas);
      return { kind: 'transformGroup', group, toCanvas: compose(place, inGroup) };
    });
  }

  /** The legacy app fails halfway through breaking a tile that is joined to itself. */
  #expectOnlyLinkRemoved(before: Design, command: Command | undefined, where: string): void {
    if (command?.kind !== 'breakEdge') throw new Error(`${where} failed in the legacy app`);
    const { edge } = command;
    const links = before.links.filter(({ a, b }) => !sameEdge(a, edge) && !sameEdge(b, edge));
    expect(links.length, where).toBe(before.links.length - 1);
    expect(this.#design, where).toEqual({ ...before, links });
  }
}

/** Every step is 10 px to the right and 25 px down. */
export function expectCopySteps(
  design: Design,
  original: number,
  copy: number,
  steps: number,
  where: string,
): void {
  const index = indexDesign(design);
  const copied = index.tiles(groupAt(design, copy));
  index.tiles(groupAt(design, original)).forEach((tile, t) => {
    const from = index.toCanvas(tile);
    const { a, b, c, d, e, f } = index.toCanvas(defined(copied[t], 'copied tile'));
    const wanted = [from.a, from.b, from.c, from.d, from.e + 10 * steps, from.f + 25 * steps] as const;
    expectAffine({ a, b, c, d, e, f }, wanted, 1e-9, `${where}, tile ${t}`);
  });
}

/** px between the corners of two joined edges. */
export function gapOf(index: DesignIndex, { a, b }: Join): number {
  const ends = [a, b].map(({ tile, edge }) => {
    const placed = index.tile(tile);
    const line = defined(shapeEdges(placed.def.shape)[edge], 'edge');
    return line.map((end) => apply(placed.toGroup, end));
  });
  const [p, q] = [defined(ends[0], 'edge'), defined(ends[1], 'edge').toReversed()];
  return Math.max(...p.map((corner, i) => distance(corner, defined(q[i], 'corner'))));
}

/**
 * Builds a design's groups again from single tiles: the first one is placed, the others are taken from the
 * palette and joined one by one, like a user would do it.
 *
 * Shapes with rounded sides don't fit exactly, so positions depend on which joins were clicked. The files
 * don't say, but edges that were clicked are the ones that fit best.
 */
export function rebuild(
  original: Design,
  newId: () => string,
): { readonly design: Design; readonly copies: ReadonlyMap<TileId, TileId> } {
  const index = indexDesign(original);
  let design: Design = {
    ...original,
    groups: [],
    links: [],
    colors: [],
  };
  const copies = new Map<TileId, TileId>();
  const copyOf = ({ tile, edge }: EdgeRef): EdgeRef => ({ tile: defined(copies.get(tile), 'tile'), edge });
  for (const group of original.groups) {
    const byFit = index
      .joins(group.id)
      .map((join) => ({ join, gap: Math.round(gapOf(index, join) * 100) }))
      .sort((p, q) => p.gap - q.gap)
      .map(({ join }) => join);

    for (const start of index.tiles(group.id)) {
      if (copies.has(start.id)) continue;
      // A new copy is turned as in the palette.
      const at = compose(index.toCanvas(start), rotation<'group', 'tile'>(-uprightTurn(start.def)));
      design = mustRun(design, { kind: 'placeTile', def: start.def.id, at }, newId);
      copies.set(start.id, tileAt(design, design.groups.length - 1, 0).id);
      for (;;) {
        const next = byFit.find(({ a, b }) => copies.has(a.tile) !== copies.has(b.tile));
        if (!next) break;
        const [fixed, added] = copies.has(next.a.tile) ? [next.a, next.b] : [next.b, next.a];
        const moving = { def: index.tile(added.tile).def.id, edge: added.edge };
        design = mustRun(design, { kind: 'joinEdges', fixed: copyOf(fixed), moving }, newId);
        const merged = indexDesign(design).tile(copyOf(fixed).tile).group.id;
        copies.set(added.tile, defined(indexDesign(design).tiles(merged).at(-1), 'added tile').id);
      }
    }
  }
  for (const { a, b } of original.links) {
    design = mustRun(design, { kind: 'linkEdges', link: { a: copyOf(a), b: copyOf(b) } }, newId);
  }
  return { design, copies };
}
