import type { GroupId, TileId } from '../../core/brand.ts';
import { type Cut, type Seam, seamFor } from '../../core/commands/seam.ts';
import { sortedBy } from '../../core/geometry/numeric.ts';
import { placeLine } from '../../core/geometry/segment.ts';
import type { Point } from '../../core/geometry/space.ts';
import { distance, midpoint, subtract } from '../../core/geometry/vector.ts';
import type { EdgeRef } from '../../core/model/design.ts';
import { type DesignIndex, edgeInGroup, indexDesign } from '../../core/model/designIndex.ts';
import { breakSeam } from '../canvas/joinAndBreak.ts';
import { isSameJoin, seamOf } from '../canvas/seams.ts';
import { turnGroup } from '../canvas/turnGroup.ts';
import { currentViewport } from '../canvas/Viewport.ts';
import { boxAround } from '../drawing/box.ts';
import { type EditorState, selectionOf } from '../store/editorState.ts';
import { editorStore } from '../store/editorStore.ts';
import { seamLabel } from '../text/names.ts';
import { announce } from '../ui/announcements.tsx';
import type { Action } from './action.ts';

// Taking tiles apart with the keyboard: pick an edge or a tile, move it with the arrow keys, pick others, and press Enter.

type State = Pick<EditorState, 'mode' | 'design'>;

/** The group that someone splits, or that is selected. */
interface InHand {
  readonly index: DesignIndex;
  readonly group: GroupId;
  readonly cut: Cut | null;
  /** The tile that was clicked. */
  readonly tile?: TileId | undefined;
}

function inHand(state: State): InHand | null {
  const selection = selectionOf(state);
  const index = indexDesign(state.design);
  if (selection.kind === 'seam') return { ...selection, index };
  return selection.kind === 'group' ? { ...selection, index, cut: null } : null;
}

export const seamInHand = (state: State): Seam | null => {
  const now = inHand(state);
  return now?.cut ? seamOf(now.index, now.cut) : null;
};

const canBeSplit = (state: State): boolean => {
  const now = inHand(state);
  return now !== null && now.index.joins(now.group).length > 0;
};

const middleOfEdge = ({ index, group }: InHand, edge: EdgeRef): Point<'canvas'> =>
  midpoint(placeLine(index.group(group).toCanvas, edgeInGroup(index, edge)));
function middleOfTile({ index }: InHand, tile: TileId): Point<'canvas'> {
  const { e, f } = index.toCanvas(index.tile(tile));
  return { x: e, y: f };
}

/** Where the last one is that was picked, or where to begin. */
function lastPlace(now: InHand): Point<'canvas'> {
  const { index, group, cut, tile } = now;
  const edge = cut?.kind === 'along' ? cut.edges.at(-1) : undefined;
  const last = cut?.kind === 'around' ? cut.tiles.at(-1) : tile;
  if (edge) return middleOfEdge(now, edge);
  return last ? middleOfTile(now, last) : turnGroup(index, group).pivot;
}

/** Joined edges that aren't picked, each by one of its tiles. */
const freeEdges = ({ index, group, cut }: InHand): readonly EdgeRef[] => {
  const picked = cut?.kind === 'along' ? cut.edges : [];
  return index
    .joins(group)
    .map(({ a }) => a)
    .filter((edge) => !picked.some((other) => isSameJoin(index, other, edge)));
};
const freeTiles = ({ index, group, cut }: InHand): readonly TileId[] => {
  const picked = new Set(cut?.kind === 'around' ? cut.tiles : []);
  return index.tiles(group).flatMap(({ id }) => (picked.has(id) ? [] : [id]));
};

function pick(now: InHand, cut: Cut): void {
  const { index, group } = now;
  editorStore.getState().select({ kind: 'seam', group, cut });
  const box = boxAround([lastPlace({ ...now, cut })]);
  if (box) currentViewport()?.reveal(box);
  announce(seamLabel(cut, seamOf(index, cut)));
}

const pickEdge: Action = {
  label: 'Pick a joined edge to cut along',
  keys: ['b'],
  modes: ['tiles'],
  onlyOnCanvas: true,
  isEnabled: canBeSplit,
  run: () => {
    const now = inHand(editorStore.getState());
    if (!now) return;
    const from = lastPlace(now);
    const [next] = sortedBy(freeEdges(now), (edge) => distance(middleOfEdge(now, edge), from));
    if (!next) return;
    const before = now.cut?.kind === 'along' ? now.cut : { kind: 'along' as const, edges: [] };
    pick(now, { ...before, edges: [...before.edges, next] });
  },
};

const pickTile: Action = {
  label: 'Pick a tile to take off',
  keys: ['t'],
  modes: ['tiles'],
  onlyOnCanvas: true,
  isEnabled: canBeSplit,
  run: () => {
    const now = inHand(editorStore.getState());
    if (!now) return;
    const from = lastPlace(now);
    const [next] = sortedBy(freeTiles(now), (tile) => distance(middleOfTile(now, tile), from));
    if (!next) return;
    pick(now, { kind: 'around', tiles: [...(now.cut?.kind === 'around' ? now.cut.tiles : []), next] });
  },
};

/** The nearest one in a direction, as the screen shows it. */
function nextTowards<T>(
  all: readonly T[],
  placeOf: (item: T) => Point<'canvas'>,
  from: Point<'canvas'>,
  towards: Point<'canvas'>,
): T | undefined {
  const ahead = all.flatMap((item) => {
    const way = subtract(placeOf(item), from);
    const along = way.x * towards.x + way.y * towards.y;
    const aside = Math.abs(way.x * towards.y) + Math.abs(way.y * towards.x);
    return along > 1 && aside <= along ? [{ item, far: along + 2 * aside }] : [];
  });
  return sortedBy(ahead, ({ far }) => far)[0]?.item;
}

const moveLast = (direction: string, x: number, y: number): Action => ({
  label: `Move the last picked one ${direction}`,
  keys: [`arrow${direction}`],
  modes: ['tiles'],
  onlyOnCanvas: true,
  isEnabled: (state) => selectionOf(state).kind === 'seam',
  run: () => {
    const now = inHand(editorStore.getState());
    if (!now?.cut) return;
    const { cut } = now;
    const from = lastPlace(now);
    if (cut.kind === 'along') {
      const next = nextTowards(freeEdges(now), (edge) => middleOfEdge(now, edge), from, { x, y });
      if (next) pick(now, { ...cut, edges: [...cut.edges.slice(0, -1), next] });
    } else {
      const next = nextTowards(freeTiles(now), (tile) => middleOfTile(now, tile), from, { x, y });
      if (next) pick(now, { ...cut, tiles: [...cut.tiles.slice(0, -1), next] });
    }
  },
});

const letGoOfLast: Action = {
  label: 'Let go of the last picked one',
  keys: ['backspace', 'delete'],
  modes: ['tiles'],
  onlyOnCanvas: true,
  isEnabled: (state) => selectionOf(state).kind === 'seam',
  run: () => {
    const now = inHand(editorStore.getState());
    if (!now?.cut) return;
    const { group, cut } = now;
    const isLast = (cut.kind === 'along' ? cut.edges : cut.tiles).length === 1;
    if (isLast) editorStore.getState().select({ kind: 'group', group });
    else if (cut.kind === 'along') pick(now, { ...cut, edges: cut.edges.slice(0, -1) });
    else pick(now, { ...cut, tiles: cut.tiles.slice(0, -1) });
  },
};

export const switchShape: Action = {
  label: 'Close the loop, or run to the outline',
  keys: ['l'],
  modes: ['tiles'],
  onlyOnCanvas: true,
  isEnabled: (state) => Boolean(seamInHand(state)?.shape),
  run: () => {
    const state = editorStore.getState();
    const now = inHand(state);
    const shape = seamInHand(state)?.shape;
    if (now?.cut?.kind !== 'along' || !shape) return;
    pick(now, { ...now.cut, shape: shape === 'loop' ? 'across' : 'loop' });
  },
};

export const breakPicked: Action = {
  label: 'Break',
  keys: ['enter'],
  modes: ['tiles'],
  onlyOnCanvas: true,
  onlyOnce: true,
  isEnabled: (state) => seamInHand(state) !== null,
  run: () => {
    const state = editorStore.getState();
    const [now, seam] = [inHand(state), seamInHand(state)];
    if (now && seam) split(now.group, seam);
  },
};

/** Takes off the tile that was clicked. */
export const detachTile: Action = {
  label: 'Detach this tile',
  keys: [],
  modes: ['tiles'],
  isEnabled: (state) => canBeSplit(state) && inHand(state)?.tile !== undefined,
  run: () => {
    const now = inHand(editorStore.getState());
    const seam = now?.tile ? seamFor(now.index, { kind: 'around', tiles: [now.tile] }) : null;
    if (now && seam) split(now.group, seam);
  },
};

function split(group: GroupId, seam: Seam): void {
  breakSeam(editorStore, group, seam);
  announce(`Broken into ${seam.parts.length} groups`);
}

export const SEAMS: readonly Action[] = [
  pickEdge,
  pickTile,
  moveLast('left', -1, 0),
  moveLast('right', 1, 0),
  moveLast('up', 0, -1),
  moveLast('down', 0, 1),
  letGoOfLast,
  switchShape,
  breakPicked,
];
