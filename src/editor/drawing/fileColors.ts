import { MODES, type Mode } from './colorModes.ts';

/**
 * What theme.css says for light and for dark mode, for drawings in files of their own. Such a file is a document that can't
 * use the colors of the page.
 */
export const FILE_COLORS = {
  canvas: ['#ffffff', '#14181f'],
  tile: ['#f8fafc', '#1b212a'],
  'tile-inferred': ['#fffbd4', '#312e13'],
  strand: ['#7f8ca0', '#74829a'],
  'edge-free': ['#465369', '#b9c4d4'],
  'edge-joined': ['#1f8048', '#4fbf7f'],
  ink: ['#18212f', '#e8ecf2'],
  'dark-strip-line': ['#000000', '#d8dee8'],
} as const;
type FileColor = keyof typeof FILE_COLORS;

export const fileColor = (name: FileColor, mode: Mode): string =>
  FILE_COLORS[name][MODES.indexOf(mode)] ?? '';

/** For the beginning of an SVG file. Everything in it can then have fill="var(--tile)" and so on. */
export function colorStyle(names: readonly FileColor[], mode: Mode): string {
  const colors = names.map((name) => `--${name}:${FILE_COLORS[name][MODES.indexOf(mode)]}`);
  return `<style>svg{${colors.join(';')}}</style>`;
}
