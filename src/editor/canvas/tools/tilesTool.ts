import { assertNever, type TileId } from '../../../core/brand.ts';
import { sameEdge } from '../../../core/commands/edges.ts';
import type { EdgeRef } from '../../../core/model/design.ts';
import type { EditorStore } from '../../store/createEditorStore.ts';
import { selectionOf, shownDesign } from '../../store/editorState.ts';
import { NOTHING, type Selection } from '../../store/mode.ts';
import { highlight } from '../highlights.ts';
import { breakEdge, joinEdges } from '../joinAndBreak.ts';
import {
  CLICK_REACH,
  joinableEdges,
  joinCommand,
  nearestEdge,
  type PickedEdge,
  waitingEdge,
} from '../joinable.ts';
import { isJustJoined, setJustJoined } from '../justJoined.ts';
import type { Precision } from '../precision.ts';
import { sceneOf } from '../scene.ts';
import { type CanvasTarget, isCovered } from '../targets.ts';
import type { CanvasPointer, CanvasTool, Cursor, Press } from '../tool.ts';
import { hold, joinByEdge, moveByTile, turnByVertex } from './dragGroup.ts';

/** What is under the pointer. */
interface Look {
  readonly target: CanvasTarget | null;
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

  function clickTile(tile: TileId, isDouble: boolean): void {
    const { select, showPanel } = store.getState();
    const { def, group } = index().tile(tile);
    select({ kind: 'group', group: group.id, tile });
    if (isDouble) showPanel({ kind: 'motif', def: def.id });
  }

  /** What the last click broke, if it broke anything. */
  let justBroken: EdgeRef | null = null;

  function clickEdge(edge: EdgeRef, precision: Precision, isDouble: boolean): void {
    const broken = isDouble ? justBroken : null;
    justBroken = null;
    // The second half of a double click was meant for what the first one broke, and there can be a free edge now, or another
    // join.
    if (broken && !index().partner(broken)) return;
    // Somebody was quick enough to undo that, so this is a click like any other. The mouse sees in red what it breaks, and a new
    // join looks after itself. A finger that taps twice hasn't seen anything yet.
    const isTooSoon = precision === 'coarse' && isDouble && !broken;
    const { select, switches, ...state } = store.getState();
    const selection = selectionOf(state);
    const waiting = waitingEdge(selection);
    if (waiting && isSameEdge(waiting, edge)) {
      select(NOTHING);
    } else if (waiting) {
      // Also if it doesn't fit: the message says why, and the edge goes on waiting.
      if (joinEdges(store, joinCommand(edge, waiting, switches.linking))) setJustJoined(edge);
    } else if (!index().partner(edge)) {
      select({ kind: 'edge', edge });
    } else if (precision === 'coarse' && !isTouched(edge, selection)) {
      // The mouse shows beforehand what a click is going to break, and a finger can't.
      select({ kind: 'join', edge });
    } else if (!isTooSoon) {
      breakEdge(store, edge);
      justBroken = edge;
    }
  }

  const isTouched = (edge: EdgeRef, selection: Selection): boolean =>
    selection.kind === 'join' &&
    [selection.edge, index().partner(selection.edge)?.edge].some((end) => end && sameEdge(end, edge));

  function pressOn(target: CanvasTarget, from: CanvasPointer): Press {
    switch (target.kind) {
      case 'tile':
      case 'vertex': {
        const { kind, tile } = target;
        // Whatever comes next is about this group. A second finger can still make it a zoom.
        if (from.precision === 'fine') hold(store, tile);
        return {
          click: (isDouble) => clickTile(tile, isDouble),
          drag: () => (kind === 'tile' ? moveByTile : turnByVertex)(store, tile, from),
        };
      }
      case 'edge': {
        const { edge } = target;
        const isFree = !index().partner(edge);
        return {
          click: (isDouble) => clickEdge(edge, from.precision, isDouble),
          drag: () => (isFree ? joinByEdge(store, edge, from) : moveByTile(store, edge.tile, from)),
        };
      }
      default:
        return assertNever(target);
    }
  }

  function look(pointer: CanvasPointer): Look {
    const { switches, ...state } = store.getState();
    const target = pointer.target();
    if (target?.kind === 'edge' && pointer.precision === 'fine' && isJustJoined(index(), target.edge)) {
      const { tile } = target.edge;
      return { target: { kind: 'tile', tile }, joinTo: null, isMisfit: false, isNewJoin: true };
    }
    setJustJoined(null);
    const waiting = waitingEdge(selectionOf(state));
    const isOnWaiting = waiting && target?.kind === 'edge' && isSameEdge(waiting, target.edge);
    if (!waiting || isOnWaiting) return { target, joinTo: null, isMisfit: false, isNewJoin: false };
    const reach = CLICK_REACH[pointer.precision] * pointer.screenPx;
    const joinable = joinableEdges(index(), waiting, switches.linking);
    const nearest = nearestEdge(joinable, pointer.at, reach);
    const joinTo = nearest && isCovered(scene(), nearest, pointer.at) ? null : nearest;
    const isMisfit = joinTo === null && target?.kind === 'edge';
    return { target, joinTo, isMisfit, isNewJoin: false };
  }

  return {
    hover: (pointer) => {
      if (!pointer) {
        highlight(null);
        setJustJoined(null);
        return 'pan';
      }
      const { target, joinTo, isMisfit } = look(pointer);
      if (joinTo) {
        highlight({ kind: 'joinTo', edge: joinTo });
        return 'pointer';
      }
      if (isMisfit) {
        highlight(null);
        return 'move';
      }
      const isJoined = target?.kind === 'edge' && index().partner(target.edge) !== undefined;
      highlight(isJoined ? { kind: 'join', edge: target.edge } : target);
      return target ? CURSORS[target.kind] : 'pan';
    },
    press: (from) => {
      const { target, joinTo, isNewJoin } = look(from);
      const tile = joinTo?.tile ?? (target?.kind === 'edge' ? target.edge.tile : target?.tile);
      // Right away and for good, so that what someone works on is always in front.
      if (tile) store.getState().raise(index().tile(tile).group.id);
      const press = target ? pressOn(target, from) : { click: () => store.getState().select(NOTHING) };
      if (joinTo) return { ...press, click: () => clickEdge(joinTo, from.precision, false) };
      // The second half of a double click was meant for the edge as well, and that is joined already.
      return isNewJoin ? { ...press, click: (isDouble) => !isDouble && press.click?.(false) } : press;
    },
  };
}

const isSameEdge = (picked: PickedEdge, edge: EdgeRef): boolean => 'tile' in picked && sameEdge(picked, edge);

const CURSORS: Readonly<Record<CanvasTarget['kind'], Cursor>> = {
  tile: 'move',
  edge: 'pointer',
  vertex: 'rotate',
};
