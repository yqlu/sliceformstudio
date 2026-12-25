import type { HexColor } from '../../core/brand.ts';
import { colorName } from '../tracing/swatches.ts';

/** As many as in the legacy app. */
const MAX_RECENT = 7;

let recent: readonly HexColor[] = [];

/** The last colors that aren't among the swatches, newest first. All pickers share them until the page is closed. */
export const recentColors = (): readonly HexColor[] => recent;

export function rememberColor(color: HexColor): void {
  recent = withRecent(recent, color);
}

export function withRecent(before: readonly HexColor[], color: HexColor): readonly HexColor[] {
  const isSwatch = colorName(color) !== color;
  if (isSwatch) return before;
  return [color, ...before.filter((other) => other !== color)].slice(0, MAX_RECENT);
}
