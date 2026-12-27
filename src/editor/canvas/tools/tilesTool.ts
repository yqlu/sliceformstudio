import { assertNever, type TileId } from '../../../core/brand.ts';
import { sameEdge } from '../../../core/commands/edges.ts';
import { hasOneWayApart } from '../../../core/commands/seam.ts';
import type { Gap } from '../../../core/gap/gaps.ts';
import type { EdgeRef } from '../../../core/model/design.ts';
import type { EditorStore } from '../../store/createEditorStore.ts';
import { selectionOf, shownDesign } from '../../store/editorState.ts';
import { NOTHING, type Selection } from '../../store/mode.ts';
import { ONLY_ONE_GROUP } from '../../text/messages.ts';
import { highlight } from '../highlights.ts';
import { breakEdge, breakSeam, joinEdges } from '../joinAndBreak.ts';
import {
  CLICK_REACH,
  joinableEdges,
  joinCommand,
  nearestEdge,
  type PickedEdge,
  waitingEdge,
} from '../joinable.ts';
import { isJustJoined, setJustJoined } from '../justJoined.ts';
import { sceneOf } from '../scene.ts';
import { isLastEdge, isSameJoin, pickedAfter, seamEdges, seamOf } from '../seams.ts';
import { type SelectedGroup, withTile } from '../selectedTiles.ts';
import { type CanvasTarget, gapUnder, isCovered, reachAt, reachInGap, targetAt } from '../targets.ts';
import type { CanvasPointer, CanvasTool, Cursor, Press } from '../tool.ts';
import { hold, joinByEdge, moveByTile, turnByVertex } from './dragGroup.ts';

/** What is under the pointer. */
interface Look {
  readonly target: CanvasTarget | null;
  /** If there is no target. */
  readonly gap: Gap | null;
  /** The joined edge that a click picks to split a group along, or lets go of. */
  readonly forSeam: EdgeRef | null;
  /** If an edge waits: the one that a click would join it to. */
  readonly joinTo: EdgeRef | null;
  /** The waiting edge can't be joined to the edge that is the target. */
  readonly isMisfit: boolean;
  /** The edge that is there has just been joined, and doesn't react yet. The target is its tile. */
  readonly isNewJoin: boolean;
}

/** Selecting, moving, turning, joining and breaking. */
export function tilesTool(store: EditorStore): CanvasTool {
  const scene = () => sceneOf(shownDesign(store.getState()));
  const index = () => scene().index;

  /** What the last click broke, if it broke anything. */
  let justBroken: EdgeRef | null = null;
  /** Whether the last click picked an edge for a seam, or let go of it. */
  let hasJustPicked = false;
  /**
   * The edge or the tile that the last click picked or let go of, for as long as the mouse stays on it. Until then, the marks show
   * what is picked, and not what one more click would make of it. Otherwise a seam would be gone as soon as somebody has clicked.
   */
  let clicked: EdgeRef | TileId | null = null;

  function clickTile(tile: TileId, isDouble: boolean): void {
    const { select, showPanel } = store.getState();
    const { def, group } = index().tile(tile);
    hasJustPicked = false;
    select({ kind: 'group', group: group.id, tiles: [tile] });
    if (isDouble) showPanel({ kind: 'motif', def: def.id });
  }

  /** The selected group, while clicks only say which of its tiles are selected. */
  function groupToSelectIn({ isShiftHeld }: CanvasPointer): SelectedGroup | null {
    const selection = selectionOf(store.getState());
    return selection.kind === 'group' && (isShiftHeld || selection.isSeveral) ? selection : null;
  }

  /** There, edges and corners count as their tile. */
  const tileUnder = ({ at }: CanvasPointer): TileId | null => {
    const found = targetAt(scene(), at, { vertex: 0, edge: 0 });
    return found && tileOf(found);
  };

  function clickMoreTiles(selected: SelectedGroup, pointer: CanvasPointer): void {
    const tile = tileUnder(pointer);
    if (!tile) return;
    const { select, say } = store.getState();
    if (index().tile(tile).group.id === selected.group) {
      clicked = tile;
      select(withTile(selected, tile));
    } else if (pointer.precision === 'coarse') {
      // The mouse has been told before the click.
      say(ONLY_ONE_GROUP);
    }
  }

  /**
   * The second half of a double click was meant for what the first one broke, and there can be something else now: another edge, or
   * a tile that has moved there. If somebody was quick enough to undo that, it is a click like any other.
   */
  const isForBroken = (isDouble: boolean): boolean =>
    isDouble && justBroken !== null && !index().partner(justBroken);

  function clickEdge(edge: EdgeRef): void {
    hasJustPicked = false;
    const { select, switches, ...state } = store.getState();
    const waiting = waitingEdge(selectionOf(state));
    if (waiting && isSameEdge(waiting, edge)) {
      select(NOTHING);
    } else if (waiting) {
      // Also if it doesn't fit: the message says why, and the edge goes on waiting.
      if (joinEdges(store, joinCommand(edge, waiting, switches.linking))) setJustJoined(edge);
    } else if (!index().partner(edge)) {
      select({ kind: 'edge', edge });
    } else {
      breakEdge(store, edge);
      justBroken = edge;
    }
  }

  /** The second half of a double click doesn't let go of it again. */
  function pick(edge: EdgeRef, isDouble: boolean): void {
    if (isDouble && hasJustPicked) return;
    const { select, ...state } = store.getState();
    const before = selectionOf(state);
    const next = pickedAfter(index(), before, edge);
    const seam = next && isLastEdge(index(), before, next) ? seamOf(index(), next.cut) : null;
    if (next && seam) {
      breakSeam(store, next.group, seam);
      [justBroken, hasJustPicked, clicked] = [edge, false, null];
      return;
    }
    [hasJustPicked, clicked] = [true, edge];
    select(next ?? NOTHING);
  }

  function pressOn(target: CanvasTarget, from: CanvasPointer, isAgain: boolean): Press {
    switch (target.kind) {
      case 'tile':
      case 'vertex': {
        const { kind, tile } = target;
        // Whatever comes next is about this group. A second finger can still make it a zoom, and Shift leaves the selected one.
        if (from.precision === 'fine' && !groupToSelectIn(from) && !isForBroken(isAgain)) hold(store, tile);
        return {
          click: (isDouble) => clickTile(tile, isDouble),
          drag: () => (kind === 'tile' ? moveByTile : turnByVertex)(store, tile, from),
        };
      }
      case 'edge': {
        const { edge } = target;
        const isFree = !index().partner(edge);
        return {
          click: () => clickEdge(edge),
          drag: () => (isFree ? joinByEdge(store, edge, from) : moveByTile(store, edge.tile, from)),
        };
      }
      default:
        return assertNever(target);
    }
  }

  /** A tile or a part of its border, or else the gap that is there. */
  function targetOf({ at, precision, screenPx, target }: CanvasPointer): Pick<Look, 'target' | 'gap'> {
    const found = target();
    const gap = found?.kind === 'tile' ? null : gapUnder(scene(), at);
    if (!found || !gap) return { target: found, gap };
    const inside = targetAt(scene(), at, reachInGap(gap, reachAt(1 / screenPx, precision)));
    return { target: inside, gap: inside ? null : gap };
  }

  /** The joined edge that a click there picks to split a group. null if it does something else, such as breaking the only way apart. */
  function pickedBy(target: CanvasTarget, { at, precision, screenPx }: CanvasPointer): EdgeRef | null {
    const selection = selectionOf(store.getState());
    const { id: group } = index().tile(tileOf(target)).group;
    const isInHand = selection.kind === 'seam' && selection.group === group;
    if (target.kind === 'edge' && index().partner(target.edge)?.isLink === false) {
      return isInHand || !hasOneWayApart(index(), target.edge) ? target.edge : null;
    }
    if (!isInHand || target.kind !== 'vertex') return null;
    // Corners don't matter to a seam, but the edges that end there do.
    const { edge: reach } = reachAt(1 / screenPx, precision);
    const nearest = nearestEdge([seamEdges(index(), group)], at, reach);
    return nearest && !isCovered(scene(), nearest, at) ? nearest : null;
  }

  function look(pointer: CanvasPointer): Look {
    const { switches, ...state } = store.getState();
    const { target, gap } = targetOf(pointer);
    const plain: Look = { target, gap, forSeam: null, joinTo: null, isMisfit: false, isNewJoin: false };
    if (target?.kind === 'edge' && isJustJoined(index(), target.edge)) {
      const { tile } = target.edge;
      return { ...plain, target: { kind: 'tile', tile }, isNewJoin: true };
    }
    setJustJoined(null);
    const waiting = waitingEdge(selectionOf(state));
    const forSeam = target && !waiting ? pickedBy(target, pointer) : null;
    if (forSeam) return { ...plain, forSeam };
    const isOnWaiting = waiting && target?.kind === 'edge' && isSameEdge(waiting, target.edge);
    if (!waiting || isOnWaiting) return plain;
    const reach = CLICK_REACH[pointer.precision] * pointer.screenPx;
    const joinable = joinableEdges(index(), waiting, switches.linking);
    const nearest = nearestEdge(joinable, pointer.at, reach);
    const joinTo = nearest && isCovered(scene(), nearest, pointer.at) ? null : nearest;
    const isMisfit = joinTo === null && target?.kind === 'edge';
    return { ...plain, joinTo, isMisfit };
  }

  function hoverForMoreTiles(selected: SelectedGroup, pointer: CanvasPointer): Cursor {
    setJustJoined(null);
    const tile = tileUnder(pointer);
    if (clicked !== tile) clicked = null;
    highlight(tile && !clicked ? { kind: 'moreTiles', tile } : null);
    const target = pointer.target();
    // A drag still does what it always does.
    if (!target || target.kind === 'vertex') return target ? CURSORS.vertex : 'pan';
    return tile && index().tile(tile).group.id === selected.group ? 'pointer' : CURSORS.tile;
  }

  function press(from: CanvasPointer, isAgain: boolean): Press {
    const { target, gap, forSeam, joinTo, isNewJoin } = look(from);
    const edge = joinTo ?? gap?.edges[0];
    const tile = edge?.tile ?? (target && tileOf(target));
    // Right away and for good, so that what someone works on is always in front.
    if (tile) store.getState().raise(index().tile(tile).group.id);
    const next: Selection = gap && edge ? { kind: 'gap', edge } : NOTHING;
    const own = target ? pressOn(target, from, isAgain) : { click: () => store.getState().select(next) };
    const selected = groupToSelectIn(from);
    // The second half of a double click doesn't let go of the tile again.
    if (selected) return { ...own, click: (isDouble) => !isDouble && clickMoreTiles(selected, from) };
    if (forSeam) return { ...own, click: (isDouble) => pick(forSeam, isDouble) };
    if (joinTo) return { ...own, click: () => clickEdge(joinTo) };
    // The second half of a double click was meant for the edge as well, and that is joined already.
    return isNewJoin ? { ...own, click: (isDouble) => !isDouble && own.click?.(false) } : own;
  }

  return {
    hover: (pointer) => {
      if (!pointer) {
        clicked = null;
        highlight(null);
        setJustJoined(null);
        return 'pan';
      }
      const selected = groupToSelectIn(pointer);
      if (selected) return hoverForMoreTiles(selected, pointer);
      const { target, gap, forSeam, joinTo, isMisfit } = look(pointer);
      if (forSeam && clicked && typeof clicked === 'object' && isSameJoin(index(), forSeam, clicked)) {
        highlight(null);
        return 'pointer';
      }
      clicked = null;
      if (forSeam) {
        const next = pickedAfter(index(), selectionOf(store.getState()), forSeam);
        highlight({ kind: 'seam', group: index().tile(forSeam.tile).group.id, cut: next?.cut ?? null });
        return 'pointer';
      }
      if (joinTo) {
        highlight({ kind: 'joinTo', edge: joinTo });
        return 'pointer';
      }
      if (isMisfit) {
        highlight(null);
        return 'move';
      }
      const [edge] = gap?.edges ?? [];
      if (edge) {
        highlight({ kind: 'gap', edge });
        return 'pointer';
      }
      const isJoined = target?.kind === 'edge' && index().partner(target.edge) !== undefined;
      highlight(isJoined ? { kind: 'join', edge: target.edge } : target);
      return target ? CURSORS[target.kind] : 'pan';
    },
    press: (from, isAgain) => {
      const { click, ...others } = press(from, isAgain);
      return {
        ...others,
        click: (isDouble) => {
          const isOver = isForBroken(isDouble);
          justBroken = null;
          if (!isOver) click?.(isDouble);
        },
      };
    },
  };
}

const tileOf = (target: CanvasTarget): TileId => (target.kind === 'edge' ? target.edge.tile : target.tile);

const isSameEdge = (picked: PickedEdge, edge: EdgeRef): boolean => 'tile' in picked && sameEdge(picked, edge);

const CURSORS: Readonly<Record<CanvasTarget['kind'], Cursor>> = {
  tile: 'move',
  edge: 'pointer',
  vertex: 'rotate',
};
