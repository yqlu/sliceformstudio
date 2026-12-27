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

/**
 * For the beginning of an SVG file. Everything in it can then have fill="var(--tile)" and so on. An <img> has the mode of the
 * page that it is on, also if someone has chosen that. Safari only does that since the end of 2026, and until then it takes
 * the mode of the system. Browsers that can't show the page in dark mode have only the light colors here too.
 */
export function colorStyle(names: readonly FileColor[]): string {
  const [light, dark] = [0, 1].map((mode) =>
    names.map((name) => `--${name}:${FILE_COLORS[name][mode]}`).join(';'),
  );
  const inDark = '@supports(color:light-dark(red,red)){@media(prefers-color-scheme:dark)';
  return `<style>svg{${light}}${inDark}{svg{${dark}}}}</style>`;
}
