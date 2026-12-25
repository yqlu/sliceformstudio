import type { HexColor } from '../../core/brand.ts';
import { colorName } from '../tracing/swatches.ts';

/** As many as in the legacy app. */
const MAX_RECENT = 7;

let recent: readonly HexColor[] = [];

/** The last colors that aren't among the swatches, newest first. All pickers share them until the page is closed. */
export const recentColors = (): readonly HexColor[] => recent;

/** `insteadOf` was only on the way to this one. */
export function rememberColor(color: HexColor, insteadOf?: HexColor | null): void {
  recent = withRecent(recent, color, insteadOf);
}

export function withRecent(
  before: readonly HexColor[],
  color: HexColor,
  insteadOf: HexColor | null = null,
): readonly HexColor[] {
  const isSwatch = colorName(color) !== color;
  const others = before.filter((other) => other !== color && other !== insteadOf);
  return isSwatch ? others : [color, ...others].slice(0, MAX_RECENT);
}
