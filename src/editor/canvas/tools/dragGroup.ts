import type { GroupId, TileId } from '../../../core/brand.ts';
import type { Command } from '../../../core/commands/command.ts';
import { type Affine, compose, translation } from '../../../core/geometry/space.ts';
import { subtract } from '../../../core/geometry/vector.ts';
import type { EdgeRef, Group } from '../../../core/model/design.ts';
import type { EditorStore } from '../../store/createEditorStore.ts';
import { shownDesign } from '../../store/editorState.ts';
import { NOTHING } from '../../store/mode.ts';
import { highlight } from '../highlights.ts';
import { DROP_REACH, joinableEdges, nearestEdge, waitingEdge } from '../joinable.ts';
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
  const { group } = indexOf(store).tile(tile);
  return follow(store, tile, group, movedWith(from, group));
}

export function turnByVertex(store: EditorStore, tile: TileId, from: CanvasPointer): Drag {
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

/** Moves the group of a free edge, and joins this edge if it is let go near one that it can be joined to. */
export function joinByEdge(store: EditorStore, edge: EdgeRef, from: CanvasPointer): Drag {
  const index = indexOf(store);
  const { group } = index.tile(edge.tile);
  const { run, select, switches, mode } = store.getState();
  // One edge at a time.
  if (waitingEdge(mode.selection)) select(NOTHING);
  const others = joinableEdges(index, edge, switches.planar).filter((other) => other.group !== group);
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
      const join = { kind: 'joinEdges', fixed, moving: edge, planar: switches.planar } as const;
      // If joining doesn't move the group, it stays where it was let go.
      const move = { kind: 'transformGroup', group: group.id, toCanvas: placeAt(pointer) } as const;
      if (run(switches.planar ? join : [move, join], () => NOTHING).ok) setJustJoined(fixed);
    },
    cancel: moving.cancel,
  };
}

/** What was moved last covers the others, so that nothing gets lost under them. */
export const movedTo = (group: GroupId, toCanvas: Affine<'group', 'canvas'>): readonly Command[] => [
  { kind: 'transformGroup', group, toCanvas },
  { kind: 'bringToFront', group },
];

const movedWith =
  (from: CanvasPointer, { toCanvas }: Group): PlaceAt =>
  ({ at }) => {
    const { x, y } = subtract(at, from.at);
    return compose(translation<'canvas'>(x, y), toCanvas);
  };

/** The group follows the pointer on the screen only. Letting go changes the design, in one step. */
function follow(store: EditorStore, tile: TileId, { id: group, toCanvas }: Group, placeAt: PlaceAt): Drag {
  highlight(null);
  const lifted = liftGroup(group);
  const stop = () => {
    lifted.putBack();
    highlight(null);
  };
  return {
    move: (pointer) => lifted.moveTo(placeAt(pointer)),
    drop: (pointer) => {
      stop();
      const { run, select, mode } = store.getState();
      // An edge that waits for another one goes on waiting while tiles are put in the right place.
      const selection = waitingEdge(mode.selection)
        ? mode.selection
        : ({ kind: 'group', group, tile } as const);
      const place = placeAt(pointer);
      if (place === toCanvas) select(selection);
      else run(movedTo(group, place), () => selection);
    },
    cancel: stop,
  };
}
