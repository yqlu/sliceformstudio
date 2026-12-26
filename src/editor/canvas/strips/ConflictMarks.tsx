import type { Point } from '../../../core/geometry/space.ts';

const RING = '[r:calc(var(--screen-px)*9)]';

/**
 * A ring at each place where two strips can't be put together. On both sides it has the color of the canvas, to be seen on red
 * strips too.
 */
export const ConflictMarks = ({ places }: { readonly places: readonly Point<'group'>[] }) => (
  <g className="fill-none">
    {places.map(({ x, y }) => (
      <g key={`${x} ${y}`} data-conflict>
        <circle cx={x} cy={y} className={`${RING} stroke-canvas [stroke-width:calc(var(--screen-px)*7)]`} />
        <circle cx={x} cy={y} className={`${RING} stroke-conflict [stroke-width:calc(var(--screen-px)*3)]`} />
      </g>
    ))}
  </g>
);
