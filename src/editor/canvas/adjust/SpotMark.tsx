import { compose, rotation, translation } from '../../../core/geometry/space.ts';
import type { Line } from '../../../core/geometry/vector.ts';
import type { Spot } from '../../adjusting/spots.ts';
import { matrix } from '../../drawing/paths.ts';

interface SpotMarkProps {
  readonly spot: Spot;
  /** The one that it is on. */
  readonly line: Line<'canvas'>;
  readonly isPointedAt: boolean;
}

/** A filled point may move, and a hollow one stays. A bar is only an end that can be dragged. */
export function SpotMark({ spot: { at, point }, line, isPointedAt }: SpotMarkProps) {
  if (!point) return <EndBar at={at} line={line} isPointedAt={isPointedAt} />;
  return (
    <circle
      data-point={point.mayMove ? 'moves' : 'stays'}
      cx={at.x}
      cy={at.y}
      className={`stroke-[calc(var(--screen-px)*2)] transition-[r] ${
        point.mayMove ? 'fill-accent stroke-canvas' : 'fill-canvas stroke-accent'
      } ${isPointedAt ? '[r:calc(var(--screen-px)*8.5)]' : '[r:calc(var(--screen-px)*6)]'}`}
    />
  );
}

function EndBar({
  at,
  line: [from, to],
  isPointedAt,
}: Pick<SpotMarkProps, 'line' | 'isPointedAt'> & Pick<Spot, 'at'>) {
  const turn = rotation<'canvas'>(Math.atan2(to.y - from.y, to.x - from.x));
  const size = isPointedAt
    ? '[height:calc(var(--screen-px)*20)] [width:calc(var(--screen-px)*5)] [x:calc(var(--screen-px)*-2.5)] [y:calc(var(--screen-px)*-10)]'
    : '[height:calc(var(--screen-px)*14)] [width:calc(var(--screen-px)*3)] [x:calc(var(--screen-px)*-1.5)] [y:calc(var(--screen-px)*-7)]';
  return (
    <g data-end transform={matrix(compose(translation(at.x, at.y), turn))}>
      <rect className={`fill-accent stroke-[calc(var(--screen-px)*1)] stroke-canvas ${size}`} />
    </g>
  );
}
