import { rulerTicks, type Tick } from './rulerTicks.ts';

/** px on the screen that ticks reach into the ruler. */
const TICK_LENGTHS: Readonly<Record<Tick['size'], number>> = { number: 14, half: 7, small: 4 };

interface RulerProps {
  readonly side: 'top' | 'left';
  /** px on the screen from the start of the ruler to the edge of the sheet. */
  readonly zero: number;
  readonly pxPerMm: number;
  /** px on the screen. */
  readonly length: number;
  /** How far the sheet goes along it, in mm. */
  readonly sheet: number;
}

/** In mm, for what is beside it right now. It has the color of the canvas where the sheet is. */
export function Ruler({ side, zero, pxPerMm, length, sheet }: RulerProps) {
  const ticks = rulerTicks({ zero, pxPerMm, length });
  const isTop = side === 'top';
  const linePath = ({ at, size }: Tick) =>
    isTop ? `M${at} 0V${-TICK_LENGTHS[size]}` : `M0 ${at}H${-TICK_LENGTHS[size]}`;
  return (
    <svg aria-hidden className={`size-full overflow-hidden border-line ${isTop ? 'border-b' : 'border-r'}`}>
      {/* Its origin is at the border to the drawing, so that nothing in it depends on how thick the ruler is. */}
      <svg x={isTop ? 0 : '100%'} y={isTop ? '100%' : 0} className="overflow-visible" aria-hidden>
        <path
          d={isTop ? `M${zero} 0v-99h${sheet * pxPerMm}v99Z` : `M0 ${zero}h-99v${sheet * pxPerMm}h99Z`}
          className="fill-canvas"
        />
        <path d={ticks.map(linePath).join('')} className="stroke-field-line" />
        {ticks
          .filter(({ size }) => size === 'number')
          .map(({ mm, at }) => (
            <text
              key={mm}
              x={isTop ? at + 3 : -5}
              y={isTop ? -6 : at + 11}
              textAnchor={isTop ? 'start' : 'end'}
              className="fill-ink-muted text-small tabular-nums"
            >
              {mm}
            </text>
          ))}
      </svg>
    </svg>
  );
}
