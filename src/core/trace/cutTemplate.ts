import type { StripSettings } from '../model/design.ts';
import { LEAST_PAPER, SAME } from '../tolerances.ts';
import { fromMm } from './paper.ts';
import type { CutLine, StripLengths } from './strip.ts';

/** px between the strips and the top and left of the sheet. */
const MARGIN = 5;
/** Share of the height that the outline leaves uncut at both ends, so that the strip stays in the sheet. */
const HOLD = 1 / 8;

type StripSizes = Pick<StripSettings, 'stripHeight' | 'interSpacing' | 'widthFactor'>;

/** Where a strip lies on the sheet, in px, and the lines that cut it. */
export interface StripOnSheet {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly lines: readonly CutLine[];
}

/** The lines of all strips. */
export const cutTemplate = (strips: readonly StripLengths[], sizes: StripSizes): readonly CutLine[] =>
  layOutStrips(strips, sizes).flatMap(({ lines }) => lines);

/**
 * One below the other. Strips can be longer than the sheet, and there can be more than fit below each other. Nothing here
 * checks that. See stripsOffSheet.
 */
export const layOutStrips = (strips: readonly StripLengths[], sizes: StripSizes): readonly StripOnSheet[] => {
  let top = MARGIN;
  return strips.map((strip) => {
    const placed = layOutStrip(strip, top, sizes);
    top += sizes.stripHeight + sizes.interSpacing;
    return placed;
  });
};

/** Slits take turns between the bottom half and the top half, starting at the bottom on every strip. */
function layOutStrip(
  strip: StripLengths,
  top: number,
  { stripHeight, widthFactor }: StripSizes,
): StripOnSheet {
  const lines: CutLine[] = [];
  const draw = (kind: CutLine['kind'], x1: number, y1: number, x2: number, y2: number) =>
    lines.push({ kind, from: { x: x1, y: y1 }, to: { x: x2, y: y2 } });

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
  return { left: MARGIN, right, top, bottom, lines };
}

/** Positions of strips. One can be in both lists. */
export interface StripsOffSheet {
  /** They reach over the right end. */
  readonly tooLong: readonly number[];
  /** They reach over the bottom, because there are too many. */
  readonly tooLow: readonly number[];
}

export function stripsOffSheet(
  strips: readonly StripOnSheet[],
  { printWidth, printHeight }: Pick<StripSettings, 'printWidth' | 'printHeight'>,
): StripsOffSheet {
  const those = (isOff: (strip: StripOnSheet) => boolean) =>
    strips.flatMap((strip, i) => (isOff(strip) ? [i] : []));
  return {
    tooLong: those(({ right }) => right > printWidth),
    tooLow: those(({ bottom }) => bottom > printHeight),
  };
}

/**
 * Slits at the very end of a strip, where the paper can't hold the strip that crosses it. Without an extension, there is one
 * at each end that is a crossing.
 */
export const slitsAtEnds = ({ left, right, lines }: StripOnSheet): readonly CutLine[] =>
  lines.filter(
    ({ kind, from: { x } }) => kind === 'slit' && (x - left < SAME.place || right - x < SAME.place),
  );

/**
 * Slits that cut a strip in two together with a neighbour, because that comes from the other side at nearly the same place.
 * Where three strips cross at one point, each of them has two such slits. `least` is in px of the sheet.
 */
export function slitsThrough(
  { lines }: StripOnSheet,
  least: number = fromMm(LEAST_PAPER),
): readonly CutLine[] {
  const slits = lines.filter(({ kind }) => kind === 'slit');
  const isNear = (slit: CutLine, other: CutLine | undefined) =>
    other !== undefined && Math.abs(slit.from.x - other.from.x) < least;
  return slits.filter((slit, i) => isNear(slit, slits[i - 1]) || isNear(slit, slits[i + 1]));
}
