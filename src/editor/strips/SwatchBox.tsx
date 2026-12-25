import type { HexColor } from '../../core/brand.ts';
import { UNPAINTED } from '../tracing/swatches.ts';

/** A color, or that of strips without one. */
export const SwatchBox = ({ color }: { readonly color: HexColor | null }) => (
  <span
    className="size-5 shrink-0 rounded-control border border-field-line forced-color-adjust-none"
    style={{ backgroundColor: color ?? UNPAINTED }}
  />
);
