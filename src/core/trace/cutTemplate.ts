import type { StripSettings } from '../model/design.ts';
import type { CutLine, StripLengths } from './strip.ts';
import { totalLength } from './stripTotals.ts';

/** px between the strips and the top and left of the sheet. */
const MARGIN = 5;
/** Share of the height that the outline leaves uncut at both ends, so that the strip stays in the sheet. */
const HOLD = 1 / 8;

/**
 * The strips laid out one below the other, as lines for a cutter. Slits take turns between the bottom half and
 * the top half, starting at the bottom on every strip.
 *
 * Strips can be longer than the sheet, and there can be more than fit below each other. Nothing here checks
 * that. See stripsOffSheet.
 */
export function cutTemplate(strips: readonly StripLengths[], settings: StripSettings): readonly CutLine[] {
  const { stripHeight, interSpacing, widthFactor } = settings;
  const lines: CutLine[] = [];
  const draw = (kind: CutLine['kind'], x1: number, y1: number, x2: number, y2: number) =>
    lines.push({ kind, from: { x: x1, y: y1 }, to: { x: x2, y: y2 } });

  let top = MARGIN;
  for (const strip of strips) {
    const middle = top + stripHeight / 2;
    const bottom = top + stripHeight;
    let width = 0;
    let cutsBottom = true;
    strip.forEach((segment, i) => {
      segment.forEach((length, j) => {
        width += length * widthFactor;
        if (j === segment.length - 1) return;
        const x = MARGIN + width;
        if (cutsBottom) draw('slit', x, middle, x, bottom);
        else draw('slit', x, top, x, middle);
        cutsBottom = !cutsBottom;
      });
      if (i < strip.length - 1) draw('crease', MARGIN + width, top, MARGIN + width, bottom);
    });
    const right = MARGIN + width;
    const hold = stripHeight * HOLD;
    draw('outline', MARGIN, top, right, top);
    draw('outline', MARGIN, bottom, right, bottom);
    draw('outline', MARGIN, top + hold, MARGIN, bottom);
    draw('outline', right, top, right, bottom - hold);
    top += stripHeight + interSpacing;
  }
  return lines;
}

/** Positions of the strips that don't fit on the sheet, either to the right or at the bottom. */
export function stripsOffSheet(strips: readonly StripLengths[], settings: StripSettings): readonly number[] {
  const { stripHeight, interSpacing, widthFactor, printWidth, printHeight } = settings;
  return strips.flatMap((strip, i) => {
    const right = MARGIN + totalLength(strip) * widthFactor;
    const bottom = MARGIN + i * (stripHeight + interSpacing) + stripHeight;
    return right > printWidth || bottom > printHeight ? [i] : [];
  });
}
