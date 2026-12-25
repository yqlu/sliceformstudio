import { expect } from 'vitest';
import {
  defined,
  degrees,
  edgeIndex,
  err,
  type GroupId,
  type Result,
  type TileDefId,
  type TileId,
} from '../../src/core/brand.ts';
import type { Command, CommandError } from '../../src/core/commands/command.ts';
import { execute } from '../../src/core/commands/execute.ts';
import { bestFit } from '../../src/core/geometry/fit.ts';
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
import type { Motif } from '../../src/core/model/tile.ts';
import { uprightTurn } from '../../src/core/model/upright.ts';
import { validateDesign } from '../../src/core/model/validate.ts';
import { generateStrands } from '../../src/core/pattern/generate.ts';
import type { StrandTable } from '../../src/core/trace/traceGroup.ts';
import { typedTileDef } from '../../src/core/typed/newTileDef.ts';
import { expectAffine, expectPoint, expectSame, idSource, openExactText, openText } from './compare.ts';
import {
  corpusText,
  type RecordedAffine,
  type RecordedGroup,
  type RecordedStrip,
  recordedScenario,
  type XY,
} from './recordings.ts';

// The shape of what tests/recorder/scenarios/joins.ts, breaks.ts, copies.ts and non-planar.ts save.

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

/** Joins as [tile, edge], [tile, edge], planar, with the lower tile first, in a fixed order. */
export function joinList(design: Design, group: GroupId): readonly string[] {
  const index = indexDesign(design);
  return index
    .joins(group)
    .map(({ a, b, planar }) => {
      const ends = [a, b].map(({ tile, edge }): XY => [index.tile(tile).position, edge]);
      ends.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
      return JSON.stringify([...ends, planar]);
    })
    .sort();
}

const placeOf = ({ transform, tiles }: RecordedGroup, t: number): Affine<'tile', 'canvas'> =>
  compose(
    affineFrom<'group', 'canvas'>(transform),
    affineFrom<'tile', 'group'>(defined(tiles[t], 'tile').transform),
  );

/** Same groups, tiles in the same order and place on the canvas, and the same joins. */
export function expectGroups(
  design: Design,
  wanted: readonly RecordedGroup[],
  polygonIDs: ReadonlyMap<TileDefId, number>,
  where: string,
  { toFile, tolerance }: Recognized = { toFile: new Map(), tolerance: POSITION_TOLERANCE },
): void {
  const index = indexDesign(design);
  expectSame(design.groups.length, wanted.length, `${where} group count`);
  wanted.forEach((group, g) => {
    const id = groupAt(design, g);
    const tiles = index.tiles(id);
    expect(
      tiles.map((tile) => polygonIDs.get(tile.def.id)),
      `${where} group ${g} tiles`,
    ).toEqual(group.tiles.map((tile) => tile.polygonID));
    tiles.forEach((mine, t) => {
      const place = compose(placeOf(group, t), toFile.get(mine.def.id) ?? identity());
      shapeVertices(mine.def.shape).forEach((vertex, v) => {
        const { x, y } = apply(place, vertex);
        const at = `${where} group ${g} tile ${t} vertex ${v}`;
        expectPoint(apply(index.toCanvas(mine), vertex), [x, y], tolerance, at);
      });
    });
    expect(joinList(design, id), `${where} group ${g} joins`).toEqual(
      group.joins.map(({ a, b, planar }) => JSON.stringify([a, b, planar])).sort(),
    );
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
  #planar = true;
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
  /** Files list strands in another order than the generators do, and strip numbers depend on it. */
  get strands(): StrandTable {
    return new Map(
      this.#design.palette.map((def) => [def.id, this.#stored.get(def.id) ?? generateStrands(def)]),
    );
  }

  /** In a new window planar mode is on. */
  #open(text: string): void {
    this.#planar = true;
    const { design, storedStrands } = openText(text);
    this.#design = design;
    this.#stored = storedStrands;
    if (this.#exact) this.#recognize(text);
    this.#defs.clear();
    const { palette }: { palette: { polygonID: number }[] } = JSON.parse(text);
    palette.forEach(({ polygonID }, i) => {
      this.#defs.set(polygonID, defined(this.#design.palette[i], 'definition').id);
    });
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
    this.#spec.steps.forEach((step, i) => {
      const where = `step ${i} (${step.action.kind})`;
      const refused = NOW_REFUSED[this.#spec.name];
      if (refused?.step === i) {
        const result = run(this.#design, defined(this.#command(step), 'command'), this.#newId);
        expect(result, `${where}: ${refused.why}`).toEqual(err({ kind: refused.error }));
        this.#openSaved(defined(this.#spec.steps.slice(i).find(isSaved), 'file saved later'));
        return;
      }
      this.#step(step, where);
      afterStep(step, where);
    });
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
      if (action.name === 'planar') this.#planar = action.on;
      return;
    }
    const before = this.#design;
    const command = this.#command(step);
    if (command) {
      const result = run(before, command, this.#newId);
      const refusal = REFUSALS.find(([part]) => step.message?.includes(part))?.[1] ?? null;
      expect(result.ok ? null : result.error.kind, `${where} refused`).toBe(refusal);
      if (result.ok) this.#design = result.value;
    }
    this.#nameNewDefinition(step);
    if (step.threw !== undefined) {
      this.#expectOnlyJoinRemoved(before, command, where);
    } else if (step.groups) {
      if (action.kind === 'copyGroup') this.#moveCopy(action.group, step, where);
      const ids = new Map([...this.#defs].map(([polygonID, def]) => [def, polygonID]));
      expectGroups(this.#design, step.groups, ids, where, {
        toFile: this.#toFile,
        tolerance: this.#exact ? RECOGNIZED_TOLERANCE : POSITION_TOLERANCE,
      });
    } else {
      expect(this.#design.groups, `${where} groups`).toEqual(before.groups);
    }
  }

  #command({ action, groups, actedOn }: RecordedStep): Command | null {
    const design = this.#design;
    const defId = (polygonID: number) => defined(this.#defs.get(polygonID), `definition ${polygonID}`);
    /** To where the mouse left the group. How the mouse moves it is up to the editor. */
    const moved = (g: number) => this.#moveTo(g, defined(groups?.at(g), 'moved group'));
    const joined = (moving: EdgeAt, fixed: EdgeAt): Command => ({
      kind: 'joinEdges',
      moving: edgeAt(design, moving),
      fixed: edgeAt(design, fixed),
      planar: this.#planar,
    });
    switch (action.kind) {
      case 'addDefinition': {
        const def = typedTileDef(action, this.#newId);
        if (!def.ok) throw new Error(`Refused: ${def.error.kind}`);
        return { kind: 'addTileDef', def: def.value };
      }
      case 'setMotif': {
        const motif: Motif =
          action.motif === 'Infer'
            ? { kind: 'infer' }
            : { kind: 'star', angle: degrees(action.params?.[0] ?? 0), depth: action.params?.[1] ?? 0 };
        return { kind: 'setMotifs', motifs: [{ def: defId(action.polygonID), motif }] };
      }
      case 'copyDefinition':
        return { kind: 'duplicateTileDef', def: defId(action.polygonID) };
      case 'deleteDefinition':
        return { kind: 'deleteTileDef', def: defId(action.polygonID) };
      case 'place': {
        const at = affineFrom<'group', 'canvas'>(defined(groups?.at(-1), 'placed group').transform);
        const def = indexDesign(this.#design).def(defId(action.polygonID));
        // The legacy app leaves it as it lies in the file, and here it is turned upright.
        const back = rotation<'group'>((def.turn ?? 0) - uprightTurn(def));
        return { kind: 'placeTile', def: def.id, at: compose(at, back) };
      }
      case 'moveGroup':
        return moved(action.group);
      case 'rotateGroup':
        return moved(action.vertex[0]);
      case 'copyGroup':
      case 'deleteGroup':
        return { kind: action.kind, group: groupAt(design, action.group) };
      case 'clickEdges': {
        const [first, second] = action.edges;
        if (!first) throw new Error('No edge was clicked');
        if (!second) return { kind: 'breakEdge', edge: edgeAt(design, first) };
        // Clicking an edge twice only selects and deselects it.
        return first.join() === second.join() ? null : joined(first, second);
      }
      case 'clickWithMouse':
        return { kind: 'breakEdge', edge: edgeAt(design, defined(actedOn, 'edge acted on')) };
      case 'dragEdge':
        return joined(action.from, action.onto);
      case 'clearCanvas':
        return { kind: 'clearCanvas' };
      default:
        return null;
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
    const design = this.#design;
    const last = design.groups.length - 1;
    expectCopySteps(design, original, last, 1, where);

    const wanted = defined(groups?.[last], 'copied group');
    this.#design = mustRun(design, this.#moveTo(last, wanted), this.#newId);
  }

  #moveTo(g: number, recorded: RecordedGroup): Command {
    const { def, toGroup } = tileAt(this.#design, g, 0);
    const place = compose(placeOf(recorded, 0), this.#toFile.get(def.id) ?? identity());
    return {
      kind: 'transformGroup',
      group: groupAt(this.#design, g),
      toCanvas: compose(place, invert(toGroup)),
    };
  }

  /** The legacy app fails halfway through breaking a tile that is joined to itself. */
  #expectOnlyJoinRemoved(before: Design, command: Command | null, where: string): void {
    if (command?.kind !== 'breakEdge') throw new Error(`${where} failed in the legacy app`);
    const { tile, edge } = command.edge;
    const group = indexDesign(before).tile(tile).group.id;
    const { position } = indexDesign(before).tile(tile);
    const mentions = (join: string) =>
      (JSON.parse(join) as unknown[]).some((end) => String(end) === `${position},${edge}`);
    expect(joinList(this.#design, group), where).toEqual(
      joinList(before, group).filter((join) => !mentions(join)),
    );
    const places = (design: Design) => {
      const index = indexDesign(design);
      return index
        .tiles(group)
        .map((placed): readonly [TileId, unknown] => [placed.id, index.toCanvas(placed)]);
    };
    expect(places(this.#design), where).toEqual(places(before));
    expect(this.#design.groups.length, where).toBe(before.groups.length);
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
  let design: Design = { ...original, groups: [], crop: { enabled: true, points: [] }, colors: [] };
  const copies = new Map<TileId, TileId>();
  const copyOf = ({ tile, edge }: EdgeRef): EdgeRef => ({ tile: defined(copies.get(tile), 'tile'), edge });
  for (const group of original.groups) {
    const byFit = index
      .joins(group.id)
      .filter((join) => join.planar)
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
        design = mustRun(design, { kind: 'joinEdges', fixed: copyOf(fixed), moving, planar: true }, newId);
        const merged = indexDesign(design).tile(copyOf(fixed).tile).group.id;
        copies.set(added.tile, defined(indexDesign(design).tiles(merged).at(-1), 'added tile').id);
      }
    }
    for (const { a, b, planar } of index.joins(group.id)) {
      if (planar) continue;
      const join = { fixed: copyOf(a), moving: copyOf(b), planar: false };
      design = mustRun(design, { kind: 'joinEdges', ...join }, newId);
    }
  }
  return { design, copies };
}
