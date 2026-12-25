import type { TileId } from '../brand.ts';
import type { ColorGroup, CropPoint, Design } from '../model/design.ts';

/** Crop points and colors on deleted tiles go with them. */
export const forgetTiles = (design: Design, gone: ReadonlySet<TileId>): Design => ({
  ...design,
  crop: { ...design.crop, points: design.crop.points.filter((point) => !gone.has(tileOf(point))) },
  colors: withoutTiles(design.colors, gone),
});

/**
 * Colors name strands by their number, which means nothing once a tile's strands are made anew. A strip keeps
 * its color through the strands it has on other tiles.
 */
export const forgetStrands = (design: Design, tiles: ReadonlySet<TileId>): Design => ({
  ...design,
  colors: withoutTiles(design.colors, tiles),
});

const tileOf = (point: CropPoint): TileId => (point.kind === 'edgeMidpoint' ? point.edge.tile : point.tile);

const withoutTiles = (colors: readonly ColorGroup[], tiles: ReadonlySet<TileId>): readonly ColorGroup[] =>
  colors
    .map((color) => ({
      ...color,
      strips: color.strips
        .map((strip) => strip.filter((ref) => !tiles.has(ref.tile)))
        .filter((strip) => strip.length > 0),
    }))
    .filter((color) => color.strips.length > 0);
