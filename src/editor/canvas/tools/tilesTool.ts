import { assertNever, type TileId } from '../../../core/brand.ts';
import { sameEdge } from '../../../core/commands/edges.ts';
import type { Gap } from '../../../core/gap/gaps.ts';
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
import { isSameJoin, pickedAfter, seamEdges } from '../seams.ts';
import { type CanvasTarget, gapUnder, isCovered, reachAt, reachInGap, targetAt } from '../targets.ts';
import type { CanvasPointer, CanvasTool, Cursor, Press } from '../tool.ts';
import { hold, joinByEdge, moveByTile, turnByVertex } from './dragGroup.ts';

/** What is under the pointer. */
interface Look {
  readonly target: CanvasTarget | null;
  /** If there is no target. */
  readonly gap: Gap | null;
  /** The joined edge that a click picks for a seam, or lets go of. */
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

  /** What the last click picked for a seam. */
  let justPicked: EdgeRef | null = null;

  /** Nothing breaks by that. The second half of a double click doesn't let go of the edge again. */
  function pickForSeam(edge: EdgeRef, isDouble: boolean): void {
    if (isDouble && justPicked && isSameJoin(index(), justPicked, edge)) return;
    justBroken = null;
    justPicked = edge;
    const { select, ...state } = store.getState();
    select(pickedAfter(index(), selectionOf(state), edge));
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

  /** A tile or a part of its border, or else the gap that is there. */
  function targetOf({ at, precision, screenPx, target }: CanvasPointer): Pick<Look, 'target' | 'gap'> {
    const found = target();
    const gap = found?.kind === 'tile' ? null : gapUnder(scene(), at);
    if (!found || !gap) return { target: found, gap };
    const inside = targetAt(scene(), at, reachInGap(gap, reachAt(1 / screenPx, precision)));
    return { target: inside, gap: inside ? null : gap };
  }

  /** With Shift, or as long as someone picks edges for a seam. */
  function edgeForSeam(
    target: CanvasTarget | null,
    { at, precision, screenPx, withShift }: CanvasPointer,
  ): EdgeRef | null {
    const selection = selectionOf(store.getState());
    if (selection.kind === 'seam') {
      const nearest = nearestEdge([seamEdges(index(), selection)], at, CLICK_REACH[precision] * screenPx);
      if (nearest && !isCovered(scene(), nearest, at)) return nearest;
    } else if (!withShift) {
      return null;
    }
    return target?.kind === 'edge' && index().partner(target.edge)?.isLink === false ? target.edge : null;
  }

  function look(pointer: CanvasPointer): Look {
    const { switches, ...state } = store.getState();
    const { target, gap } = targetOf(pointer);
    const plain: Look = { target, gap, forSeam: null, joinTo: null, isMisfit: false, isNewJoin: false };
    if (target?.kind === 'edge' && pointer.precision === 'fine' && isJustJoined(index(), target.edge)) {
      const { tile } = target.edge;
      return { ...plain, target: { kind: 'tile', tile }, isNewJoin: true };
    }
    setJustJoined(null);
    const forSeam = edgeForSeam(target, pointer);
    if (forSeam) return { ...plain, forSeam };
    const waiting = waitingEdge(selectionOf(state));
    const isOnWaiting = waiting && target?.kind === 'edge' && isSameEdge(waiting, target.edge);
    if (!waiting || isOnWaiting) return plain;
    const reach = CLICK_REACH[pointer.precision] * pointer.screenPx;
    const joinable = joinableEdges(index(), waiting, switches.linking);
    const nearest = nearestEdge(joinable, pointer.at, reach);
    const joinTo = nearest && isCovered(scene(), nearest, pointer.at) ? null : nearest;
    const isMisfit = joinTo === null && target?.kind === 'edge';
    return { ...plain, joinTo, isMisfit };
  }

  return {
    hover: (pointer) => {
      if (!pointer) {
        highlight(null);
        setJustJoined(null);
        return 'pan';
      }
      const { target, gap, forSeam, joinTo, isMisfit } = look(pointer);
      if (forSeam) {
        const { picked } = pickedAfter(index(), selectionOf(store.getState()), forSeam);
        highlight({ kind: 'seam', edge: forSeam, picked });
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
    press: (from) => {
      const { target, gap, forSeam, joinTo, isNewJoin } = look(from);
      const edge = forSeam ?? joinTo ?? gap?.edges[0];
      const tile = edge?.tile ?? (target?.kind === 'edge' ? target.edge.tile : target?.tile);
      // Right away and for good, so that what someone works on is always in front.
      if (tile) store.getState().raise(index().tile(tile).group.id);
      const next: Selection = gap && edge ? { kind: 'gap', edge } : NOTHING;
      const press = target ? pressOn(target, from) : { click: () => store.getState().select(next) };
      if (forSeam) return { ...press, click: (isDouble) => pickForSeam(forSeam, isDouble) };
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
