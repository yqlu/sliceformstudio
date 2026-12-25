/** mm */
export interface SheetSize {
  readonly width: number;
  readonly height: number;
}
interface CommonSheet extends SheetSize {
  readonly name: string;
}

/** Lying on their longer side, because strips are long. */
export const COMMON_SHEETS: readonly CommonSheet[] = [
  { name: 'Laser cutter, 32 × 18 in', width: 812.8, height: 457.2 },
  { name: 'A3', width: 420, height: 297 },
  { name: 'A4', width: 297, height: 210 },
  { name: 'Letter', width: 279.4, height: 215.9 },
  { name: 'Cutting mat, 12 × 12 in', width: 304.8, height: 304.8 },
  { name: 'Cutting mat, 24 × 12 in', width: 609.6, height: 304.8 },
];

/** The one with this size, whichever way it lies. */
export const commonSheet = (size: SheetSize): CommonSheet | undefined =>
  COMMON_SHEETS.find((sheet) => isSameSize(sheet, size) || isSameSize(sheet, turned(size)));

/** Lies the same way as the sheet before it. */
export const lyingLike = (before: SheetSize, sheet: SheetSize): SheetSize =>
  before.height > before.width ? turned(sheet) : sheet;

const turned = ({ width, height }: SheetSize): SheetSize => ({ width: height, height: width });

const isSameSize = (a: SheetSize, b: SheetSize): boolean => a.width === b.width && a.height === b.height;
