import { defined } from '../../../core/brand.ts';
import { roundTo } from '../../../core/geometry/numeric.ts';

/** px on the screen between two numbers. A number with 4 digits needs about 30. */
const MIN_NUMBER_DISTANCE = 50;

export interface Tick {
  readonly mm: number;
  /** px on the screen from the start of the ruler. */
  readonly at: number;
  readonly size: 'number' | 'half' | 'small';
}

interface RulerPlace {
  /** px on the screen from the start of the ruler to 0 mm. */
  readonly zero: number;
  readonly pxPerMm: number;
  /** px on the screen. */
  readonly length: number;
}

/** The ticks from 0 mm on that are in view, ten from one number to the next, as on the rulers that people have. */
export function rulerTicks({ zero, pxPerMm, length }: RulerPlace): readonly Tick[] {
  // Nothing has a size before the first layout.
  if (pxPerMm <= 0) return [];
  const step = roundDistance(MIN_NUMBER_DISTANCE / pxPerMm) / 10;
  const first = Math.max(0, Math.ceil(-zero / pxPerMm / step));
  const last = Math.floor((length - zero) / pxPerMm / step);
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i): Tick => {
    const tick = first + i;
    return {
      mm: roundTo(tick * step, 6),
      at: zero + tick * step * pxPerMm,
      size: tick % 10 === 0 ? 'number' : tick % 5 === 0 ? 'half' : 'small',
    };
  });
}

/** The next one of 1, 2, 5, 10, 20, 50 and so on. */
function roundDistance(min: number): number {
  const power = 10 ** Math.floor(Math.log10(min));
  return power * defined([1, 2, 5, 10].find((step) => step * power >= min) ?? 10, 'step');
}
