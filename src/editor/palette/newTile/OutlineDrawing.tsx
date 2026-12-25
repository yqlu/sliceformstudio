import type { ReactNode } from 'react';
import { EDGE_UNIT, roundTo } from '../../../core/geometry/numeric.ts';
import { type Polygon, polygonEdges } from '../../../core/geometry/polygon.ts';
import type { Point } from '../../../core/geometry/space.ts';
import { add, direction, distance, type Line, midpoint, norm, scale } from '../../../core/geometry/vector.ts';
import { boxAround } from '../../drawing/box.ts';
import { polygonPath, segmentsPath } from '../../drawing/paths.ts';
import { interiorAngle } from './closing.ts';

/** px, as long as there is room for them. */
const SIZE = { width: 320, height: 260 };
/** Around the outline, for the lengths of its sides. */
const MARGIN = 30;
/** Even a single side doesn't fill the whole drawing. */
const MAX_ZOOM = 1.8;
/** px. Along shorter sides, numbers would run into each other. */
const MIN_SIDE = 28;
/** px from a side or a corner to the middle of its label. */
const TO_LENGTH = 14;
const TO_ANGLE = 22;

interface OutlineDrawingProps {
  /** In px at 1:1, clockwise. If the outline isn't closed, also the end of the last side. */
  readonly corners: Polygon<'tile'>;
  /** An open outline may just not be finished yet. */
  readonly state: 'closed' | 'open' | 'wrong';
  /** Adds what people type: the lengths and the angles. The side that lists begin with stands out. */
  readonly hasNumbers?: boolean;
}

export function OutlineDrawing({ corners, state, hasNumbers = false }: OutlineDrawingProps) {
  const box = boxAround(corners);
  if (!box) return null;
  const zoom = Math.min(
    MAX_ZOOM,
    (SIZE.width - 2 * MARGIN) / Math.max(1, box.right - box.left),
    (SIZE.height - 2 * MARGIN) / Math.max(1, box.bottom - box.top),
  );
  const points: Polygon<'tile'> = corners.map(({ x, y }) => ({
    x: SIZE.width / 2 + (x - (box.left + box.right) / 2) * zoom,
    y: SIZE.height / 2 + (y - (box.top + box.bottom) / 2) * zoom,
  }));
  const isClosed = state === 'closed';
  const edges = polygonEdges(points);
  const sides = isClosed ? edges : edges.slice(0, -1);
  return (
    <svg
      viewBox={`0 0 ${SIZE.width} ${SIZE.height}`}
      aria-hidden
      className="w-full fill-none text-small [stroke-linecap:round]"
    >
      {isClosed ? (
        <path d={polygonPath(points)} className="fill-tile" />
      ) : (
        <path
          d={segmentsPath(edges.slice(-1))}
          className={state === 'wrong' ? 'stroke-danger' : 'stroke-edge-free'}
          strokeDasharray="3 4"
        />
      )}
      <path d={segmentsPath(sides)} className="stroke-edge-free" strokeWidth={1.5} />
      {hasNumbers && (
        <>
          <path d={segmentsPath(sides.slice(0, 1))} className="stroke-accent" strokeWidth={3} />
          {sides.map((side, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: its place is all that a side is known by
            <SideLabel key={i} side={side} zoom={zoom} />
          ))}
          {sides.map((side, i) => {
            const next = isClosed ? sides[(i + 1) % sides.length] : sides[i + 1];
            // biome-ignore lint/suspicious/noArrayIndexKey: as above
            return next && <AngleLabel key={i} before={side} after={next} />;
          })}
        </>
      )}
    </svg>
  );
}

function SideLabel({ side, zoom }: { readonly side: Line<'tile'>; readonly zoom: number }) {
  const length = distance(...side);
  if (length < MIN_SIDE) return null;
  return (
    <Label at={add(midpoint(side), scale(outward(side), TO_LENGTH))} color="fill-ink">
      {roundTo(length / zoom / EDGE_UNIT, 2)}
    </Label>
  );
}

function AngleLabel({ before, after }: { readonly before: Line<'tile'>; readonly after: Line<'tile'> }) {
  if (Math.min(distance(...before), distance(...after)) < MIN_SIDE) return null;
  const angle = interiorAngle(before, after);
  // On the side of the corner that is less than 180 degrees. If the corner is sharp, there is only room further away.
  const away = TO_ANGLE / Math.max(0.45, Math.sin((angle * Math.PI) / 360));
  const toLabel = scale(unit(add(outward(before), outward(after))), angle > 180 ? away : -away);
  return (
    <Label at={add(after[0], toLabel)} color="fill-ink-muted">
      {roundTo(angle, 1)}°
    </Label>
  );
}

interface LabelProps {
  readonly at: Point<'tile'>;
  readonly color: string;
  readonly children: ReactNode;
}

const Label = ({ at: { x, y }, color, children }: LabelProps) => (
  <text x={x} y={y} textAnchor="middle" dominantBaseline="central" className={color}>
    {children}
  </text>
);

const unit = (vector: Point<'tile'>): Point<'tile'> => scale(vector, 1 / Math.max(norm(vector), 1e-9));

/** Outlines go clockwise, so outside is on the left of someone who walks along a side. */
function outward(side: Line<'tile'>): Point<'tile'> {
  const { x, y } = unit(direction(side));
  return { x: y, y: -x };
}
