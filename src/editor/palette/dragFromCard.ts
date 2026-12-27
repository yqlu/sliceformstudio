import { defined, type EdgeIndex } from '../../core/brand.ts';
import { apply, type Point, translation } from '../../core/geometry/space.ts';
import { midpoint } from '../../core/geometry/vector.ts';
import { indexDesign } from '../../core/model/designIndex.ts';
import { shapeEdges } from '../../core/model/shape.ts';
import type { TileDef } from '../../core/model/tile.ts';
import type { Follower } from '../canvas/followPress.ts';
import { highlight } from '../canvas/highlights.ts';
import { joinEdges } from '../canvas/joinAndBreak.ts';
import { DROP_REACH, joinCommand, nearestJoinable } from '../canvas/joinable.ts';
import { setJustJoined } from '../canvas/justJoined.ts';
import { precisionOf } from '../canvas/precision.ts';
import type { Viewport } from '../canvas/Viewport.ts';
import { turnOf } from '../drawing/turn.ts';
import { editorStore } from '../store/editorStore.ts';
import { showDragged } from './DraggedTile.tsx';

/** Brings a copy of a tile to the canvas. If it is held by an edge, letting go near another edge joins the two. */
export function dragFromCard(def: TileDef, edge: EdgeIndex | null, viewport: Viewport): Follower {
  const { design, opened, run, switches } = editorStore.getState();
  // The pointer is in the middle of the tile or of the edge.
  const hold: Point<'group'> =
    edge === null
      ? { x: 0, y: 0 }
      : apply(turnOf(def), midpoint(defined(shapeEdges(def.shape)[edge], 'edge')));
  const picked = edge === null ? null : { def: def.id, edge };
  const index = indexDesign(design);

  const edgeNear = (event: PointerEvent) =>
    picked && viewport.isInside(event)
      ? nearestJoinable(
          index,
          picked,
          switches,
          viewport.toCanvas(event),
          DROP_REACH[precisionOf(event)] / viewport.zoom,
        )
      : null;
  const stop = () => {
    highlight(null);
    showDragged(null);
  };
  return {
    move: (event) => {
      const { zoom } = viewport;
      const to = edgeNear(event);
      const [x, y] = [event.clientX - hold.x * zoom, event.clientY - hold.y * zoom];
      showDragged({ def, zoom, x, y, held: edge });
      if (picked) highlight({ kind: 'joinable', picked, to });
    },
    drop: (event) => {
      stop();
      // The tile went away with its design.
      if (editorStore.getState().opened !== opened || !viewport.isInside(event)) return;
      // The next key is for the new tile.
      viewport.focus();
      const { x, y } = viewport.toCanvas(event);
      const place = {
        kind: 'placeTile',
        def: def.id,
        at: translation<'group', 'canvas'>(x - hold.x, y - hold.y),
      } as const;
      const fixed = edgeNear(event);
      if (picked && fixed) {
        const join = joinCommand(fixed, picked, switches);
        if (joinEdges(editorStore, join, { start: place })) setJustJoined(fixed);
        return;
      }
      run(place, ({ groups }) => {
        const placed = defined(groups.at(-1), 'new group');
        return { kind: 'group', group: placed.id, tiles: placed.tiles.map(({ id }) => id) };
      });
    },
    cancel: stop,
  };
}
