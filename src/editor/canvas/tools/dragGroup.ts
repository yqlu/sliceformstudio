import type { TileId } from '../../../core/brand.ts';
import { type Affine, compose, translation } from '../../../core/geometry/space.ts';
import { subtract } from '../../../core/geometry/vector.ts';
import type { EdgeRef, Group } from '../../../core/model/design.ts';
import type { EditorStore } from '../../store/createEditorStore.ts';
import { selectionOf, shownDesign } from '../../store/editorState.ts';
import { NOTHING } from '../../store/mode.ts';
import { highlight } from '../highlights.ts';
import { joinEdges } from '../joinAndBreak.ts';
import { DROP_REACH, joinableEdges, joinCommand, nearestEdge, waitingEdge } from '../joinable.ts';
import { setJustJoined } from '../justJoined.ts';
import { liftGroup } from '../liftGroup.ts';
import { sceneOf } from '../scene.ts';
import type { CanvasPointer, Drag } from '../tool.ts';
import { turnGroup } from '../turnGroup.ts';

/** Radians, while Shift is held. */
const TURN_STEP = Math.PI / 12;

const indexOf = (store: EditorStore) => sceneOf(shownDesign(store.getState())).index;

/** Where the group is, for each place of the pointer. */
type PlaceAt = (pointer: CanvasPointer) => Affine<'group', 'canvas'>;

export function moveByTile(store: EditorStore, tile: TileId, from: CanvasPointer): Drag {
  hold(store, tile);
  const { group } = indexOf(store).tile(tile);
  return follow(store, tile, group, movedWith(from, group));
}

export function turnByVertex(store: EditorStore, tile: TileId, from: CanvasPointer): Drag {
  hold(store, tile);
  const index = indexOf(store);
  const { group } = index.tile(tile);
  const { pivot, by } = turnGroup(index, group.id);
  const angleOf = ({ at }: CanvasPointer) => Math.atan2(at.y - pivot.y, at.x - pivot.x);
  return follow(store, tile, group, (pointer) => {
    const angle = angleOf(pointer) - angleOf(from);
    const snapped = pointer.event.shiftKey ? Math.round(angle / TURN_STEP) * TURN_STEP : angle;
    return snapped === 0 ? group.toCanvas : by(snapped);
  });
}

/**
 * Moves the group of a free edge, and joins this edge if it is let go near one that it can be joined to. That is about the
 * edge, so it doesn't select the group.
 */
export function joinByEdge(store: EditorStore, edge: EdgeRef, from: CanvasPointer): Drag {
  const index = indexOf(store);
  const { group } = index.tile(edge.tile);
  const { select, switches, ...state } = store.getState();
  // One edge at a time.
  if (waitingEdge(selectionOf(state))) select(NOTHING);
  const others = joinableEdges(index, edge, switches.linking).filter((other) => other.group !== group);
  const edgeNear = ({ at, precision, screenPx }: CanvasPointer) =>
    nearestEdge(others, at, DROP_REACH[precision] * screenPx);
  const placeAt = movedWith(from, group);
  const moving = follow(store, edge.tile, group, placeAt);
  return {
    move: (pointer) => {
      moving.move(pointer);
      highlight({ kind: 'joinable', picked: edge, to: edgeNear(pointer) });
    },
    drop: (pointer) => {
      const fixed = edgeNear(pointer);
      if (!fixed) {
        moving.drop(pointer);
        return;
      }
      moving.cancel();
      const join = joinCommand(fixed, edge, switches.linking);
      const move = { kind: 'transformGroup', group: group.id, toCanvas: placeAt(pointer) } as const;
      // From there it goes to the edge, or stays if joining doesn't move anything.
      if (joinEdges(store, join, switches.linking ? { after: move } : { start: move })) setJustJoined(edge);
    },
    cancel: moving.cancel,
  };
}

const movedWith =
  (from: CanvasPointer, { toCanvas }: Group): PlaceAt =>
  ({ at }) => {
    const { x, y } = subtract(at, from.at);
    return compose(translation<'canvas'>(x, y), toCanvas);
  };

/**
 * Selects the group that someone has in hand, so that it looks the same until it is let go and after that. An edge that waits
 * for another one goes on waiting while tiles are put in the right place, and a seam goes along with its group.
 */
export function hold(store: EditorStore, tile: TileId): void {
  const { select, ...state } = store.getState();
  const selection = selectionOf(state);
  const { id: group, tiles } = indexOf(store).tile(tile).group;
  const isAboutGroup = selection.kind === 'group' || selection.kind === 'seam';
  if (waitingEdge(selection) || (isAboutGroup && selection.group === group)) return;
  // In a larger group, a click says which tile "Edit motif" is about.
  select({ kind: 'group', group, tile: tiles.length === 1 ? tile : undefined });
}

/** The group follows the pointer on the screen only. Letting go changes the design, in one step. */
function follow(store: EditorStore, tile: TileId, { id: group, toCanvas }: Group, placeAt: PlaceAt): Drag {
  // The same as before the drag: this is about the whole group.
  highlight({ kind: 'tile', tile });
  const lifted = liftGroup(group);
  const stop = () => {
    lifted.putBack();
    highlight(null);
  };
  return {
    move: (pointer) => lifted.moveTo(placeAt(pointer)),
    drop: (pointer) => {
      stop();
      const place = placeAt(pointer);
      if (place !== toCanvas) store.getState().run({ kind: 'transformGroup', group, toCanvas: place });
    },
    cancel: stop,
  };
}
