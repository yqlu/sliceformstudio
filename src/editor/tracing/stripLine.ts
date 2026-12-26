import { contrast } from '../drawing/contrast.ts';
import { FILE_COLORS } from '../drawing/fileColors.ts';

/** With less than this, only its outline shows where a strip is. */
const VISIBLE = 2;

/**
 * Which color of the theme the outline of a strip has. It is black, and only strips that can hardly be seen on the canvas in
 * dark mode have one that is light there.
 */
export const stripLine = (color: string): 'strip-line' | 'dark-strip-line' =>
  contrast(color, FILE_COLORS.canvas[1]) < VISIBLE ? 'dark-strip-line' : 'strip-line';
