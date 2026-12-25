import type { TileId } from '../brand.ts';
import { changeStrips } from '../model/colors.ts';
import type { Design } from '../model/design.ts';

/** Links and colors on deleted tiles go with them. */
export const forgetTiles = (design: Design, gone: ReadonlySet<TileId>): Design => ({
  ...design,
  links: design.links.filter(({ a, b }) => !gone.has(a.tile) && !gone.has(b.tile)),
  colors: changeStrips(design.colors, (strip) => strip.filter(({ tile }) => !gone.has(tile))),
});
