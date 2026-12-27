import type { Line, Piece } from './design.ts';
import { depthAt, type Homography, type Place, seen } from './homography.ts';

/** px */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/** Nearer to the horizon than this, places get so far away from each other that a piece is only a streak. */
const NEAR_HORIZON = 0.12;

/** The strips as the camera sees them, in an SVG file as large as the photo. */
export function drawingOnPhoto(
  pieces: readonly Piece[],
  matrix: Homography,
  { width, height }: Size,
  { title, ground }: { readonly title: string; readonly ground: string },
): string {
  const paths = new Map<string, string[]>();
  for (const { outline, paper } of pieces) {
    if (outline.some((place) => depthAt(matrix, place) < NEAR_HORIZON)) continue;
    const places = outline.map((place) => seen(matrix, place));
    const isBeside = (side: (place: Place) => boolean) => places.every(side);
    if (isBeside(({ x }) => x < 0) || isBeside(({ x }) => x > width)) continue;
    if (isBeside(({ y }) => y < 0) || isBeside(({ y }) => y > height)) continue;
    const path = `M${places.map(({ x, y }) => `${short(x)} ${short(y)}`).join('L')}Z`;
    paths.set(paper, [...(paths.get(paper) ?? []), path]);
  }
  const strips = [...paths].map(([paper, parts]) => `<path fill="${paper}" d="${parts.join('')}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<title>${title}</title>
<rect width="${width}" height="${height}" fill="${ground}"/>
<g stroke="#000" stroke-width="1.5" stroke-linejoin="round">
${strips.join('\n')}
</g>
</svg>
`;
}

/** px in the photo. The dark one is behind the bright one, so that people see the lines on white and on yellow, too. */
const [BRIGHT, DARK] = [1.6, 3.6];

/** The middle lines of the strips as the camera sees them, with nothing behind them. */
export function linesOnPhoto(
  lines: readonly Line[],
  matrix: Homography,
  { width, height }: Size,
  { title, color = '#ffee00' }: { readonly title: string; readonly color?: string | undefined },
): string {
  let path = '';
  let last = '';
  for (const { from, to } of lines) {
    if ([from, to].some((place) => depthAt(matrix, place) < NEAR_HORIZON)) continue;
    const [start, end] = [seen(matrix, from), seen(matrix, to)];
    if (Math.max(start.x, end.x) < 0 || Math.min(start.x, end.x) > width) continue;
    if (Math.max(start.y, end.y) < 0 || Math.min(start.y, end.y) > height) continue;
    const [begins, ends] = [start, end].map(({ x, y }) => `${short(x)} ${short(y)}`);
    path += `${begins === last ? '' : `M${begins}`}L${ends}`;
    last = ends ?? '';
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<title>${title}</title>
<g fill="none" stroke-linejoin="round" stroke-linecap="round">
<defs><path id="lines" d="${path}"/></defs>
<use href="#lines" stroke="#000" stroke-opacity="0.55" stroke-width="${DARK}"/>
<use href="#lines" stroke="${color}" stroke-width="${BRIGHT}"/>
</g>
</svg>
`;
}

const short = (value: number): number => Math.round(value * 10) / 10;

/** Lines with the px next to them, to read places from. It lies on a picture of this part. */
export function grid({
  left,
  top,
  width,
  height,
}: Size & { readonly left: number; readonly top: number }): string {
  const step = 10 ** Math.floor(Math.log10(width / 5));
  const size = width / 90;
  const lines: string[] = [];
  for (let x = Math.ceil(left / step) * step; x < left + width; x += step) {
    lines.push(`<path d="M${x} ${top}v${height}"/><text x="${x + size / 4}" y="${top + size}">${x}</text>`);
  }
  for (let y = Math.ceil(top / step) * step; y < top + height; y += step) {
    lines.push(
      `<path d="M${left} ${y}h${width}"/><text x="${left + size / 4}" y="${y - size / 4}">${y}</text>`,
    );
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${left} ${top} ${width} ${height}">
<g stroke="#f0f" stroke-width="${width / 2000}" font-family="sans-serif" font-size="${size}">
${lines.join('\n').replaceAll('<text', '<text stroke="none" fill="#f0f"')}
</g>
</svg>
`;
}
