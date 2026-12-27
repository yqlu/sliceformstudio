import type { Ref } from 'react';
import type { EdgeIndex } from '../../core/brand.ts';
import { apply } from '../../core/geometry/space.ts';
import { shapeEdges, shapeVertices } from '../../core/model/shape.ts';
import type { TileDef } from '../../core/model/tile.ts';
import type { Strand } from '../../core/pattern/strand.ts';
import { boxAround } from './box.ts';
import { matrix, motifPath, polygonPath, segmentsPath, strandsPath } from './paths.ts';
import { tileFill } from './tileFill.ts';
import { turnOf } from './turn.ts';

/** px around the drawing, for the width of its lines. */
const MARGIN = 2;

/** An edge to draw attention to. The looks are the same as on the canvas. */
export interface EdgeMark {
  readonly edge: EdgeIndex;
  readonly look: 'hover' | 'joinable' | 'picked';
}
const MARKS: Readonly<Record<EdgeMark['look'], { readonly color: string; readonly width: number }>> = {
  hover: { color: 'stroke-accent', width: 5 },
  joinable: { color: 'stroke-accent/75', width: 4 },
  picked: { color: 'stroke-accent', width: 6 },
};

interface TileDrawingProps {
  readonly def: TileDef;
  /** px, for both sides. Tiles that would be smaller at 1:1 are drawn at 1:1. */
  readonly size: number;
  /** Instead of those that its motif makes. */
  readonly strands?: readonly Strand[] | undefined;
  readonly marks?: readonly EdgeMark[];
  readonly ref?: Ref<SVGSVGElement>;
}

/** A tile with its strands, turned as in the palette. */
export function TileDrawing({ def, size, strands, marks = [], ref }: TileDrawingProps) {
  const turn = turnOf(def);
  const corners = shapeVertices(def.shape).map((corner) => apply(turn, corner));
  const box = boxAround(corners);
  if (!box) return null;
  const [width, height] = [box.right - box.left, box.bottom - box.top];
  const scale = Math.min(1, (size - 2 * MARGIN) / Math.max(width, height));
  const margin = MARGIN / scale;
  return (
    <svg
      ref={ref}
      aria-hidden
      width={width * scale + 2 * MARGIN}
      height={height * scale + 2 * MARGIN}
      viewBox={`${box.left - margin} ${box.top - margin} ${width + 2 * margin} ${height + 2 * margin}`}
      className="max-h-full max-w-full overflow-visible fill-none"
    >
      <path d={polygonPath(corners)} className={tileFill(def)} />
      <path
        d={strands ? strandsPath(strands) : motifPath(def)}
        transform={matrix(turn)}
        className="stroke-strand"
        strokeWidth={1.25 / scale}
        strokeLinejoin="round"
      />
      <path d={polygonPath(corners)} className="stroke-edge-free" strokeWidth={1.5 / scale} />
      <g transform={matrix(turn)} strokeLinecap="round">
        {marks.map(({ edge, look }) => (
          <path
            key={edge}
            d={segmentsPath(shapeEdges(def.shape).slice(edge, edge + 1))}
            className={MARKS[look].color}
            strokeWidth={MARKS[look].width / scale}
          />
        ))}
      </g>
    </svg>
  );
}
