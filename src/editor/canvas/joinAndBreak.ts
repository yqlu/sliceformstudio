import type { GroupId, TileId } from '../../core/brand.ts';
import type { Command } from '../../core/commands/command.ts';
import { executeAll } from '../../core/commands/execute.ts';
import type { Seam } from '../../core/commands/seam.ts';
import { sortedBy } from '../../core/geometry/numeric.ts';
import { placeLine } from '../../core/geometry/segment.ts';
import { type Affine, compose, invert } from '../../core/geometry/space.ts';
import { midpoint } from '../../core/geometry/vector.ts';
import type { Design, EdgeRef } from '../../core/model/design.ts';
import { type DesignIndex, edgeOf, indexDesign } from '../../core/model/designIndex.ts';
import type { EditorStore } from '../store/createEditorStore.ts';
import { selectionOf, shownDesign } from '../store/editorState.ts';
import { NOTHING, type Selection } from '../store/mode.ts';
import { cropMessage } from '../text/messages.ts';
import type { JoinCommand } from './joinable.ts';
import { type GroupPath, pathTo, startMotion } from './motion.ts';
import { middleOfTile } from './scene.ts';
import { afterDetaching } from './selectedTiles.ts';

type Join = Extract<Command, { kind: 'joinEdges' }>;

interface JoinOptions {
  /** Part of the same undo step. */
  readonly after?: Command;
  /** Puts what is joined where it is on the screen, if the design has it elsewhere or not at all. It comes from there. */
  readonly start?: Command;
  /** Nothing, if left out. */
  readonly select?: (joined: Design) => Selection;
}

/** The new group is in front. Linking only glues the edges. False if that can't be, after saying why. */
export function joinEdges(
  store: EditorStore,
  join: JoinCommand,
  { after, start, select = () => NOTHING }: JoinOptions = {},
): boolean {
  const { run, raise, say } = store.getState();
  const before = shownDesign(store.getState());
  const joined = run(after ? [after, join] : join, select);
  if (!joined.ok) return false;
  if (joined.cropChange) say(cropMessage(joined.cropChange));
  if (join.kind === 'joinEdges') {
    raise(indexDesign(joined.value).tile(join.fixed.tile).group.id);
    bringTogether(store, before, join, start);
  }
  return true;
}

export function breakEdge(store: EditorStore, edge: EdgeRef): void {
  const command = { kind: 'breakEdge', edge } as const;
  const index = indexDesign(shownDesign(store.getState()));
  // Nothing moves if a link goes.
  if (index.partner(edge)?.isLink) store.getState().run(command, () => NOTHING);
  else split(store, index.tile(edge.tile).group.id, command);
}

/** Breaks all of the seam at once. */
export const breakSeam = (store: EditorStore, group: GroupId, { joins }: Seam): void =>
  split(store, group, { kind: 'breakSeam', edges: joins.map(({ a }) => a) });

/** Takes tiles off along the border around them. In one piece, they are selected after that, so that something can be done with it. */
export function detachTiles(
  store: EditorStore,
  group: GroupId,
  tiles: readonly TileId[],
  { joins }: Seam,
): void {
  const command = { kind: 'breakSeam', edges: joins.map(({ a }) => a) } as const;
  split(store, group, command, (design) => afterDetaching(indexDesign(design), tiles));
}

/** In front is what gets selected, or else the smallest part, because that is most often the one that someone wants to have. */
function split(
  store: EditorStore,
  group: GroupId,
  command: Command,
  select: (broken: Design) => Selection = () => NOTHING,
): void {
  const { design, run, raise } = store.getState();
  const before = indexDesign(shownDesign(store.getState()));
  const others = new Set(design.groups.map(({ id }) => id).filter((id) => id !== group));
  const broken = run(command, select);
  if (!broken.ok) return;
  const parts = broken.value.groups.filter(({ id }) => !others.has(id));
  const [smallest] = sortedBy(parts, ({ tiles }) => tiles.length);
  const selection = selectionOf(store.getState());
  const front = selection.kind === 'group' ? selection.group : smallest?.id;
  if (front) raise(front);

  const drawn = shownDesign(store.getState());
  const now = indexDesign(drawn);
  const paths = parts.flatMap(({ id, toCanvas, tiles: [first] }) => {
    if (!first) return [];
    const detour = detourOf(now, first.id, before, first.id);
    return [[id, pathTo(toCanvas, detour, middleOfTile(now, first.id))] as const];
  });
  startMotion(store, { drawn, paths: new Map(paths) });
}

/** Shows the two groups as they were, until the one that moves has arrived. */
function bringTogether(store: EditorStore, before: Design, join: Join, start: Command | undefined): void {
  let made = 0;
  // Only tiles move, so nobody has to work out colors.
  const plain = { ...before, colors: [] };
  const started = executeAll(plain, start ? [start] : [], () => `coming${made++}`);
  if (!started.ok) return;
  const { fixed, moving } = join;
  // A copy from the palette was put on top just now, unless it comes from nowhere.
  const tile = 'tile' in moving ? moving.tile : start && started.value.groups.at(-1)?.tiles[0]?.id;
  const goal = indexDesign(shownDesign(store.getState()));
  const arrived = goal.partner(fixed)?.edge.tile;
  if (!tile || !arrived) return;
  const from = indexDesign(started.value);
  const { group } = from.tile(tile);
  if (from.hasTile(fixed.tile) && from.tile(fixed.tile).group === group) return;
  const drawn = executeAll(started.value, [{ kind: 'bringToFront', group: group.id }], () => '');
  if (!drawn.ok) return;
  const detour = detourOf(goal, arrived, from, tile);
  const anchor = midpoint(placeLine(goal.toCanvas(goal.tile(fixed.tile)), edgeOf(goal, fixed)));
  const path: GroupPath = pathTo(compose(invert(detour), group.toCanvas), detour, anchor);
  startMotion(store, { drawn: drawn.value, paths: new Map([[group.id, path]]) });
}

/** Leads from the place of a tile to the one that it, or its copy, had before. */
const detourOf = (
  goal: DesignIndex,
  tile: TileId,
  before: DesignIndex,
  same: TileId,
): Affine<'canvas', 'canvas'> =>
  compose(before.toCanvas(before.tile(same)), invert(goal.toCanvas(goal.tile(tile))));
