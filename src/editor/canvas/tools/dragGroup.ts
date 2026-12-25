import type { GroupId, TileId } from '../../../core/brand.ts';
import { type Affine, compose, translation } from '../../../core/geometry/space.ts';
import { subtract } from '../../../core/geometry/vector.ts';
import type { EdgeRef } from '../../../core/model/design.ts';
import type { EditorStore } from '../../store/createEditorStore.ts';
import { selectionOf, shownDesign } from '../../store/editorState.ts';
import { NOTHING, type Selection } from '../../store/mode.ts';
import { highlight } from '../highlights.ts';
import { DROP_REACH, joinableEdges, nearestEdge, waitingEdge } from '../joinable.ts';
import { liftGroup } from '../liftGroup.ts';
import { sceneOf } from '../scene.ts';
import type { CanvasPointer, Drag } from '../tool.ts';
import { turnGroup } from '../turnGroup.ts';

/** Radians, while Shift is held. */
const TURN_STEP = Math.PI / 12;

/** The tile that the pointer holds, and where it took it. */
export interface Grip {
  readonly tile: TileId;
  readonly from: CanvasPointer;
}

const indexOf = (store: EditorStore) => sceneOf(shownDesign(store.getState())).index;

/** Where the group is, for each place of the pointer. */
type PlaceAt = (pointer: CanvasPointer) => Affine<'group', 'canvas'>;

export function moveByTile(store: EditorStore, { tile, from }: Grip): Drag {
  const { group } = indexOf(store).tile(tile);
  return follow(store, { tile, group: group.id }, movedWith(from, group.toCanvas));
}

export function turnByVertex(store: EditorStore, { tile, from }: Grip): Drag {
  const index = indexOf(store);
  const { group } = index.tile(tile);
  const { pivot, by } = turnGroup(index, group.id);
  const angleOf = ({ at }: CanvasPointer) => Math.atan2(at.y - pivot.y, at.x - pivot.x);
  return follow(store, { tile, group: group.id }, (pointer) => {
    const angle = angleOf(pointer) - angleOf(from);
    const snapped = pointer.event.shiftKey ? Math.round(angle / TURN_STEP) * TURN_STEP : angle;
    return snapped === 0 ? group.toCanvas : by(snapped);
  });
}

/** Moves the group of a free edge, and joins this edge if it is let go near one that it can be joined to. */
export function joinByEdge(store: EditorStore, edge: EdgeRef, from: CanvasPointer): Drag {
  const index = indexOf(store);
  const { group } = index.tile(edge.tile);
  const { run, select, switches } = store.getState();
  // One edge at a time.
  if (waitingEdge(selectionOf(store.getState()))) select(NOTHING);
  const others = joinableEdges(index, edge, switches.planar).filter((other) => other.group !== group);
  const edgeNear = ({ at, precision, screenPx }: CanvasPointer) =>
    nearestEdge(others, at, DROP_REACH[precision] * screenPx);
  const placeAt = movedWith(from, group.toCanvas);
  const moving = follow(store, { tile: edge.tile, group: group.id }, placeAt);
  highlight({ kind: 'joinable', picked: edge, to: edgeNear(from) });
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
      const join = { kind: 'joinEdges', fixed, moving: edge, planar: switches.planar } as const;
      // If joining doesn't move the group, it stays where it was let go.
      const move = { kind: 'transformGroup', group: group.id, toCanvas: placeAt(pointer) } as const;
      run(switches.planar ? join : [move, join], () => NOTHING);
    },
    cancel: moving.cancel,
  };
}

const movedWith =
  (from: CanvasPointer, toCanvas: Affine<'group', 'canvas'>): PlaceAt =>
  ({ at }) => {
    const { x, y } = subtract(at, from.at);
    return compose(translation<'canvas'>(x, y), toCanvas);
  };

interface Held {
  readonly group: GroupId;
  readonly tile: TileId;
}

/** The group follows the pointer on the screen only. Letting go changes the design, in one step. */
function follow(store: EditorStore, { group, tile }: Held, placeAt: PlaceAt): Drag {
  highlight(null);
  const { toCanvas } = indexOf(store).group(group);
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
      const { run, select, ...state } = store.getState();
      // An edge that waits for another one goes on waiting while tiles are put in the right place.
      const isWaiting = waitingEdge(selectionOf(state)) !== null;
      const held: Selection = isWaiting ? selectionOf(state) : { kind: 'group', group, tile };
      if (place === toCanvas) select(held);
      else run({ kind: 'transformGroup', group, toCanvas: place }, () => held);
    },
    cancel: stop,
  };
}
