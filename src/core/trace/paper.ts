import type { StripSettings } from '../model/design.ts';

/** px of a design or a sheet in a millimeter. The legacy app counts 90 px to an inch. */
export const PX_PER_MM = 90 / 25.4;

export const toMm = (px: number): number => px / PX_PER_MM;
export const fromMm = (mm: number): number => mm * PX_PER_MM;

/** How long something of a strip is on paper, in mm. `length` is in px of the design. */
export const mmOnPaper = (length: number, { widthFactor }: Pick<StripSettings, 'widthFactor'>): number =>
  toMm(length * widthFactor);
