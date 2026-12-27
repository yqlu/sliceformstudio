import { memo } from 'react';
import { useStore } from 'zustand/react';
import { createStore } from 'zustand/vanilla';
import type { EdgeIndex } from '../../core/brand.ts';
import { shapeEdges } from '../../core/model/shape.ts';
import type { TileDef } from '../../core/model/tile.ts';
import { lineWidths } from '../canvas/lineWidths.ts';
import { matrix, motifPath, outlinePath, segmentsPath } from '../drawing/paths.ts';
import { tileFill } from '../drawing/tileFill.ts';
import { turnOf } from '../drawing/turn.ts';

interface Picture {
  readonly def: TileDef;
  /** Of the canvas, so that the tile is as large as it will be there. */
  readonly zoom: number;
  /** The edge that it is held by, to join it. null if it is held by its inside. */
  readonly held: EdgeIndex | null;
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
  const { x, y, def, zoom, held } = dragged;
  return (
    <div
      className="pointer-events-none fixed top-0 left-0 z-20 will-change-transform"
      style={{ transform: `translate(${x}px, ${y}px)` }}
    >
      <TilePicture def={def} zoom={zoom} held={held} />
    </div>
  );
}

const TilePicture = memo(function TilePicture({ def, zoom, held }: Picture) {
  const { strand, edge } = lineWidths(zoom);
  return (
    <svg
      aria-hidden
      width={1}
      height={1}
      className="block overflow-visible fill-none [stroke-linejoin:round]"
    >
      <g transform={`scale(${zoom}) ${matrix(turnOf(def))}`}>
        <path d={outlinePath(def.shape)} className={tileFill(def)} />
        <path d={motifPath(def)} className="stroke-strand" strokeWidth={strand} />
        <path d={outlinePath(def.shape)} className="stroke-edge-free" strokeWidth={edge} />
        {held !== null && (
          <path
            d={segmentsPath(shapeEdges(def.shape).slice(held, held + 1))}
            className="stroke-accent [stroke-linecap:round]"
            strokeWidth={edge + 6 / zoom}
          />
        )}
      </g>
    </svg>
  );
});
