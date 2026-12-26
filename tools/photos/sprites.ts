import { readFile } from 'node:fs/promises';

/** px in the sheet. */
export interface Cut {
  readonly name: string;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Where the pictures of an old sprite sheet are. Its styles made the sheet `width`% as wide as one picture and moved it with
 * negative margins, which are a share of that width too.
 */
export async function cutsIn(
  sheet: string,
  size: { width: number; height: number },
): Promise<readonly Cut[]> {
  const css = await readFile(`tools/sprites/${sheet}-sprite.less`, 'utf8');
  const rules = css.matchAll(
    /img\.icon-([^{]+)\{width:([\d.]+)%;margin-top:-?([\d.]+)%;margin-bottom:-?([\d.]+)%;margin-left:-?([\d.]+)%\}/g,
  );
  return [...rules].map(([, name = '', ...numbers]) => {
    const [zoom = 0, above = 0, below = 0, before = 0] = numbers.map(Number);
    const width = size.width / (zoom / 100);
    const px = (share: number) => Math.round((share / 100) * width);
    const top = px(above);
    return { name, left: px(before), top, width: Math.round(width), height: size.height - top - px(below) };
  });
}
