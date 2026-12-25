import { assertNever, type TileId } from '../../../core/brand.ts';
import { sameEdge } from '../../../core/commands/edges.ts';
import type { EdgeRef } from '../../../core/model/design.ts';
import type { EditorStore } from '../../store/createEditorStore.ts';
import { selectionOf, shownDesign } from '../../store/editorState.ts';
import { NOTHING } from '../../store/mode.ts';
import { highlight } from '../highlights.ts';
import { CLICK_REACH, joinableEdges, nearestEdge, type PickedEdge, waitingEdge } from '../joinable.ts';
import { sceneOf } from '../scene.ts';
import type { CanvasTarget, Precision } from '../targets.ts';
import type { CanvasPointer, CanvasTool, Cursor, Press } from '../tool.ts';
import { joinByEdge, moveByTile, turnByVertex } from './dragGroup.ts';

/** Selecting, moving, turning, joining and breaking. */
export function tilesTool(store: EditorStore): CanvasTool {
  const index = () => sceneOf(shownDesign(store.getState())).index;

  /** If it is refused, the edge goes on waiting. */
  function join(fixed: EdgeRef, moving: PickedEdge): void {
    const { run, switches } = store.getState();
    run({ kind: 'joinEdges', fixed, moving, planar: switches.planar }, () => NOTHING);
  }

  function clickTile(tile: TileId, isDouble: boolean): void {
    const { select, showPanel } = store.getState();
    const { def, group } = index().tile(tile);
    select({ kind: 'group', group: group.id, tile });
    if (isDouble) showPanel({ kind: 'motif', def: def.id });
  }

  /** `waiting` can't be joined to this one, or it is this one. */
  function clickFreeEdge(edge: EdgeRef, waiting: PickedEdge | null): void {
    const { select } = store.getState();
    if (!waiting) select({ kind: 'edge', edge });
    else if ('tile' in waiting && sameEdge(waiting, edge)) select(NOTHING);
    else join(edge, waiting);
  }

  function clickJoinedEdge(edge: EdgeRef, partner: EdgeRef, precision: Precision, isDouble: boolean): void {
    const { run, select, mode } = store.getState();
    const touched = mode.selection.kind === 'join' ? mode.selection.edge : null;
    // The mouse shows what it is going to break, and a finger can't.
    const isSure =
      precision === 'fine' || (touched && (sameEdge(touched, edge) || sameEdge(touched, partner)));
    if (!isSure) select({ kind: 'join', edge });
    // A double click breaks one join at most. Its first click moves the tiles, and another join can be there then.
    else if (!isDouble) run({ kind: 'breakEdge', edge }, () => NOTHING);
  }

  function pressOn(target: CanvasTarget, waiting: PickedEdge | null, from: CanvasPointer): Press {
    switch (target.kind) {
      case 'tile':
        return {
          click: (isDouble) => clickTile(target.tile, isDouble),
          drag: () => moveByTile(store, { tile: target.tile, from }),
        };
      case 'vertex':
        return {
          click: (isDouble) => clickTile(target.tile, isDouble),
          drag: () => turnByVertex(store, { tile: target.tile, from }),
        };
      case 'edge': {
        const { edge } = target;
        const partner = index().partner(edge)?.edge;
        if (!partner) {
          return { click: () => clickFreeEdge(edge, waiting), drag: () => joinByEdge(store, edge, from) };
        }
        return {
          click: (isDouble) => {
            // It is refused, and the message says why.
            if (waiting) join(edge, waiting);
            else clickJoinedEdge(edge, partner, from.precision, isDouble);
          },
          drag: () => moveByTile(store, { tile: edge.tile, from }),
        };
      }
      default:
        return assertNever(target);
    }
  }

  /** What is under the pointer. `joinTo` is the edge that a click would join the waiting one to. */
  function look(pointer: CanvasPointer) {
    const state = store.getState();
    const waiting = waitingEdge(selectionOf(state));
    const target = pointer.target();
    const isWaitingEdge =
      waiting && 'tile' in waiting && target?.kind === 'edge' && sameEdge(target.edge, waiting);
    if (!waiting || isWaitingEdge) return { target, waiting, joinTo: null };
    const joinable = joinableEdges(index(), waiting, state.switches.planar);
    const reach = CLICK_REACH[pointer.precision] * pointer.screenPx;
    return { target, waiting, joinTo: nearestEdge(joinable, pointer.at, reach) };
  }

  return {
    hover: (pointer) => {
      const { target, joinTo } = pointer ? look(pointer) : { target: null, joinTo: null };
      if (joinTo) {
        highlight({ kind: 'joinTo', edge: joinTo });
        return 'pointer';
      }
      const isJoined = target?.kind === 'edge' && index().partner(target.edge) !== undefined;
      highlight(isJoined ? { kind: 'join', edge: target.edge } : target);
      return target ? CURSORS[target.kind] : 'pan';
    },
    press: (from) => {
      const { target, waiting, joinTo } = look(from);
      const press = target
        ? pressOn(target, waiting, from)
        : { click: () => store.getState().select(NOTHING) };
      return joinTo && waiting ? { ...press, click: () => join(joinTo, waiting) } : press;
    },
  };
}

const CURSORS: Readonly<Record<CanvasTarget['kind'], Cursor>> = {
  tile: 'move',
  edge: 'pointer',
  vertex: 'rotate',
};
