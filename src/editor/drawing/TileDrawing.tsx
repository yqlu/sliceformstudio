import { radians } from '../../core/brand.ts';
import { apply, rotation } from '../../core/geometry/space.ts';
import { shapeVertices } from '../../core/model/shape.ts';
import type { TileDef } from '../../core/model/tile.ts';
import type { Strand } from '../../core/pattern/strand.ts';
import { boxAround } from './box.ts';
import { matrix, motifPath, polygonPath, strandsPath } from './paths.ts';

/** px around the drawing, for the width of its lines. */
const MARGIN = 2;

interface TileDrawingProps {
  readonly def: TileDef;
  /** px, for both sides. Tiles that would be smaller at 1:1 are drawn at 1:1. */
  readonly size: number;
  /** Instead of those that its motif makes. */
  readonly strands?: readonly Strand[] | undefined;
}

/** A tile with its strands, turned as in the palette. */
export function TileDrawing({ def, size, strands }: TileDrawingProps) {
  const turn = rotation<'tile', 'group'>(def.turn ?? radians(0));
  const corners = shapeVertices(def.shape).map((corner) => apply(turn, corner));
  const box = boxAround(corners);
  if (!box) return null;
  const [width, height] = [box.right - box.left, box.bottom - box.top];
  const scale = Math.min(1, (size - 2 * MARGIN) / Math.max(width, height));
  const margin = MARGIN / scale;
  return (
    <svg
      aria-hidden
      width={width * scale + 2 * MARGIN}
      height={height * scale + 2 * MARGIN}
      viewBox={`${box.left - margin} ${box.top - margin} ${width + 2 * margin} ${height + 2 * margin}`}
      className="max-h-full max-w-full fill-none"
    >
      <path d={polygonPath(corners)} className="fill-tile stroke-edge-free" strokeWidth={1.25 / scale} />
      <path
        d={strands ? strandsPath(strands) : motifPath(def)}
        transform={matrix(turn)}
        className="stroke-strand"
        strokeWidth={1.5 / scale}
        strokeLinejoin="round"
      />
    </svg>
  );
}
