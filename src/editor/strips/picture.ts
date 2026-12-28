import { roundTo } from '../../core/geometry/numeric.ts';
import { type Affine, apply, invert } from '../../core/geometry/space.ts';
import type { Box } from '../drawing/box.ts';
import type { Mode } from '../drawing/colorModes.ts';
import { fileColor } from '../drawing/fileColors.ts';
import { matrix } from '../drawing/paths.ts';
import { stripLine } from '../tracing/stripLine.ts';
import type { StripView } from '../tracing/stripView.ts';
import { UNPAINTED } from '../tracing/swatches.ts';

/** px */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/** What a picture leaves free around the whole design, as a part of its longer side: enough that nothing looks cut off. */
const MARGIN = 0.03;

/** The part of the canvas that has all strips. null if there are none. */
export function wholeDesign({ box }: Pick<StripView, 'box'>): Box | null {
  if (!box) return null;
  const { width, height } = sizeOf(box);
  const margin = MARGIN * Math.max(width, height);
  return {
    left: box.left - margin,
    top: box.top - margin,
    right: box.right + margin,
    bottom: box.bottom + margin,
  };
}

/** The part of the canvas that is on the screen. `size` is that of the canvas there. */
export function partInView(view: Affine<'canvas', 'screen'>, { width, height }: Size): Box {
  const toCanvas = invert(view);
  const { x: left, y: top } = apply(toCanvas, { x: 0, y: 0 });
  const { x: right, y: bottom } = apply(toCanvas, { x: width, y: height });
  return { left, top, right, bottom };
}

export const sizeOf = ({ left, top, right, bottom }: Box): Size => ({
  width: right - left,
  height: bottom - top,
});

/** In whole px, with this many on the longer side. */
export function sizeWith(longer: number, box: Box): Size {
  const { width, height } = sizeOf(box);
  const scale = longer / Math.max(width, height);
  // Something very long and thin still needs one.
  const inPx = (side: number) => Math.max(1, Math.round(side * scale));
  return { width: inPx(width), height: inPx(height) };
}

interface PictureOptions {
  readonly title: string;
  /** How large it is when nobody says otherwise. As large as on the canvas at 1:1, if left out. */
  readonly size?: Size;
  /** In dark mode, dark strips have a line that can be seen, as on the canvas. Light, if left out. */
  readonly mode?: Mode;
  /** Whether the canvas is behind them, in its color for that mode. Otherwise there is nothing. */
  readonly hasGround?: boolean;
}

/** Strips as on the canvas, as an SVG file that any program can read. Many don't know the variables of CSS. */
export function stripPicture(
  { design, surfaces }: StripView,
  part: Box,
  { title, size = sizeOf(part), mode = 'light', hasGround = false }: PictureOptions,
): string {
  const [left, top] = [short(part.left), short(part.top)];
  const [width, height] = [short(sizeOf(part).width), short(sizeOf(part).height)];
  // As on the canvas, see StripsDrawing.
  const { outline } = design.settings;
  const line = outline ? ' stroke="#000000" stroke-width="0.5"' : '';
  const ownLine = (fill: string): string =>
    mode === 'dark' && outline && stripLine(fill) === 'dark-strip-line'
      ? ` stroke="${fileColor('dark-strip-line', mode)}"`
      : '';
  const groups = surfaces.map(({ toCanvas, strips }) => {
    const paths = strips.map(
      ({ color, drawn }) =>
        `<path fill="${color ?? UNPAINTED}"${ownLine(color ?? UNPAINTED)} d="${drawn.path}"/>`,
    );
    return `<g transform="${matrix(toCanvas)}"${line}>\n${paths.join('\n')}\n</g>`;
  });
  const ground = hasGround
    ? `<rect x="${left}" y="${top}" width="${width}" height="${height}" fill="${fileColor('canvas', mode)}"/>\n`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${short(size.width)}" height="${short(size.height)}" viewBox="${left} ${top} ${width} ${height}">
<title>${asXml(title)}</title>
${ground}${groups.join('\n')}
</svg>
`;
}

/** 0.001 px, as in the paths of the strips. */
const short = (value: number): number => roundTo(value, 3);

const ENTITIES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
/** Without the characters that XML doesn't allow in any form. A picture with one of them can't be opened. */
const asXml = (text: string): string =>
  text
    .replace(/[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/[&<>]/g, (character) => ENTITIES[character] ?? character);
