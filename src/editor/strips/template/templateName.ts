import type { HexColor } from '../../../core/brand.ts';
import { withEnding } from '../../files/fileName.ts';
import { colorName } from '../../tracing/swatches.ts';

/** What the file is called if nobody types another name, for example "festival_deep_purple" or "festival_12AB9F". */
export function templateName(design: string, color: HexColor | null): string {
  const name = colorName(color);
  const isCode = name.startsWith('#');
  return withEnding(design, `_${isCode ? name.slice(1) : name.toLowerCase().replaceAll(' ', '_')}`);
}
