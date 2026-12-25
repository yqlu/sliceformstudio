import { memo } from 'react';
import { useStore } from 'zustand/react';
import { createStore } from 'zustand/vanilla';
import type { TileDef } from '../../core/model/tile.ts';
import { lineWidths } from '../canvas/lineWidths.ts';
import { matrix, motifPath, outlinePath } from '../drawing/paths.ts';
import { turnOf } from '../drawing/turn.ts';

interface Picture {
  readonly def: TileDef;
  /** Of the canvas, so that the tile is as large as it will be there. */
  readonly zoom: number;
}
interface Dragged extends Picture {
  /** Where the middle of the tile is in the window. */
  readonly x: number;
  readonly y: number;
}

const store = createStore<{ readonly dragged: Dragged | null }>(() => ({ dragged: null }));
export const showDragged = (dragged: Dragged | null): void => store.setState({ dragged });

/** The tile that follows the pointer on its way from the palette to the canvas. */
export function DraggedTile() {
  const dragged = useStore(store, (state) => state.dragged);
  if (!dragged) return null;
  const { x, y, def, zoom } = dragged;
  return (
    <div
      className="pointer-events-none fixed top-0 left-0 z-20 will-change-transform"
      style={{ transform: `translate(${x}px, ${y}px)` }}
    >
      <TilePicture def={def} zoom={zoom} />
    </div>
  );
}

const TilePicture = memo(function TilePicture({ def, zoom }: Picture) {
  const { strand, edge } = lineWidths(zoom);
  return (
    <svg
      aria-hidden
      width={1}
      height={1}
      className="block overflow-visible fill-none [stroke-linejoin:round]"
    >
      <g transform={`scale(${zoom}) ${matrix(turnOf(def))}`}>
        <path d={outlinePath(def.shape)} className="fill-tile stroke-edge-free" strokeWidth={edge} />
        <path d={motifPath(def)} className="stroke-strand" strokeWidth={strand} />
      </g>
    </svg>
  );
});
