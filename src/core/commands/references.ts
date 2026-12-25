import type { TileId } from '../brand.ts';
import { changeStrips } from '../model/colors.ts';
import type { CropPoint, Design } from '../model/design.ts';

/** Crop points and colors on deleted tiles go with them. */
export const forgetTiles = (design: Design, gone: ReadonlySet<TileId>): Design => ({
  ...design,
  crop: { ...design.crop, points: design.crop.points.filter((point) => !gone.has(tileOf(point))) },
  colors: changeStrips(design.colors, (strip) => strip.filter(({ tile }) => !gone.has(tile))),
});

const tileOf = (point: CropPoint): TileId => (point.kind === 'edgeMidpoint' ? point.edge.tile : point.tile);
