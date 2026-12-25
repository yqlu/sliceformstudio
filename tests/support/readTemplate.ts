import { defined } from '../../src/core/brand.ts';
import type { CutLine } from '../../src/core/trace/strip.ts';

export interface ReadTemplate {
  /** mm */
  readonly width: number;
  readonly height: number;
  /** px */
  readonly viewBox: readonly number[];
  readonly groups: readonly ReadGroup[];
}
interface ReadGroup {
  readonly id: string;
  readonly title: string;
  readonly attributes: string;
  /** The lines of each path. */
  readonly paths: readonly (readonly Omit<CutLine, 'kind'>[])[];
}

/** What is in the file of a cutting template, for the few things of SVG that it uses. */
export function readTemplate(svg: string): ReadTemplate {
  const root = defined(/<svg [^>]*>/.exec(svg)?.[0], 'svg');
  const attribute = (name: string, unit = '') =>
    defined(new RegExp(` ${name}="([^"]*)${unit}"`).exec(root)?.[1], name);
  return {
    width: Number(attribute('width', 'mm')),
    height: Number(attribute('height', 'mm')),
    viewBox: attribute('viewBox').split(' ').map(Number),
    groups: [...svg.matchAll(/<g id="(\w+)"([^>]*)>\n<title>([^<]*)<\/title>(.*?)<\/g>/gs)].map(
      ([, id = '', attributes = '', title = '', content = '']) => ({
        id,
        title,
        attributes,
        paths: [...content.matchAll(/<path d="([^"]*)"\/>/g)].map(([, path = '']) => linesOf(path)),
      }),
    ),
  };
}

const linesOf = (path: string): ReadGroup['paths'][number] =>
  path
    .split('M')
    .slice(1)
    .map((line) => {
      const [x1, y1, x2, y2] = line.split(/[ L]/).map(Number);
      const place = (x: number | undefined, y: number | undefined) => ({
        x: defined(x, 'x'),
        y: defined(y, 'y'),
      });
      return { from: place(x1, y1), to: place(x2, y2) };
    });
