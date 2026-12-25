import { type HexColor, hexColor } from '../../core/brand.ts';
import { SWATCHES } from '../tracing/swatches.ts';

const byName = new Map(SWATCHES.flat().map(({ name, color }) => [name.toLowerCase(), color]));

/** What style sheets make of a text, as a code such as #008080. null if it is no color. */
export type ReadCss = (text: string) => string | null;

/**
 * Reads the code or the name of a color. Some names mean one color here and another one in style sheets, for example Teal.
 * Those of the swatches come first, because that is what the list calls them.
 */
export function readColor(text: string, readCss: ReadCss = readInBrowser): HexColor | null {
  const typed = text.trim().replace(/\s+/g, ' ').toLowerCase();
  if (typed === '') return null;
  // Colors that let something shine through have no code with six digits.
  return byName.get(typed) ?? hexColor(typed) ?? hexColor(readCss(typed) ?? '');
}

function readInBrowser(text: string): string | null {
  const context = document.createElement('canvas').getContext('2d');
  if (!context) return null;
  // It leaves out what isn't a color, and still has the one before.
  const after = (before: string): string => {
    context.fillStyle = before;
    context.fillStyle = text;
    return String(context.fillStyle);
  };
  const color = after('#000000');
  return color === after('#ffffff') ? color : null;
}
