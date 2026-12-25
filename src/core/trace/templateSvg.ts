import { roundTo } from '../geometry/numeric.ts';
import type { StripSettings } from '../model/design.ts';
import { layOutStrips, type StripOnSheet } from './cutTemplate.ts';
import { toMm } from './paper.ts';
import type { CutLine, StripLengths } from './strip.ts';

interface Cut {
  readonly kind: CutLine['kind'];
  readonly id: string;
  readonly title: string;
  /** By this, cutters are told what to do with a line. */
  readonly color: string;
}

/** In the order in which they should be cut, because a strip can move once its outline is cut. */
const CUTS: readonly Cut[] = [
  { kind: 'crease', id: 'creases', title: 'Creases, only scored', color: '#ff0000' },
  { kind: 'slit', id: 'slits', title: 'Slits', color: '#000000' },
  { kind: 'outline', id: 'outlines', title: 'Outlines', color: '#0000ff' },
];

export interface CutPaths extends Cut {
  /** SVG paths in px of the sheet, one for each strip that has such lines. */
  readonly paths: readonly string[];
}

/** What a cutter follows. No line is there twice. */
export function cutPaths(strips: readonly StripOnSheet[]): readonly CutPaths[] {
  const lines = strips.map((_, i) => withoutShared(strips, i));
  return CUTS.map((cut) => ({
    ...cut,
    paths: lines
      .map((ofStrip) => ofStrip.filter(({ kind }) => kind === cut.kind))
      .filter((some) => some.length > 0)
      .map((some) => some.map(linePath).join('')),
  }));
}

/**
 * The lines of a strip without those that a neighbour has too. Without space between strips, the bottom of one is the top
 * of the next, and only the longer of the two lines is left.
 */
function withoutShared(strips: readonly StripOnSheet[], at: number): readonly CutLine[] {
  const [above, strip, below] = [strips[at - 1], strips[at], strips[at + 1]];
  if (!strip) return [];
  const isShared = ({ from, to }: CutLine) =>
    from.y === to.y &&
    ((above?.bottom === from.y && above.right >= strip.right) ||
      (below?.top === from.y && below.right > strip.right));
  return strip.lines.filter((line) => !isShared(line));
}

/** 0.001 px are 0.0003 mm. */
const short = (px: number): number => roundTo(px, 3);

const linePath = ({ from, to }: CutLine): string =>
  `M${short(from.x)} ${short(from.y)}L${short(to.x)} ${short(to.y)}`;

/**
 * The sheet as an SVG file for a cutter. It has its size in mm, while its lines are in px of the sheet, as in the files of
 * the legacy app. Inkscape shows the groups as layers.
 */
export function templateSvg(strips: readonly StripLengths[], settings: StripSettings): string {
  const { printWidth, printHeight } = settings;
  const mm = (px: number) => `${roundTo(toMm(px), 3)}mm`;
  const groups = cutPaths(layOutStrips(strips, settings)).map(
    ({ id, title, color, paths }) =>
      `<g id="${id}" inkscape:groupmode="layer" inkscape:label="${title}" fill="none" stroke="${color}" stroke-width="0.1">
<title>${title}</title>
${paths.map((path) => `<path d="${path}"/>\n`).join('')}</g>
`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${mm(printWidth)}" height="${mm(printHeight)}" viewBox="0 0 ${short(printWidth)} ${short(printHeight)}">
${groups.join('')}</svg>
`;
}
