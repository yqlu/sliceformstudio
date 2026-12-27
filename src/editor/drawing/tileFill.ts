import { isDrawn, type TileDef } from '../../core/model/tile.ts';

/** The class for the area of a tile, wherever a single one is drawn. */
export const tileFill = (def: TileDef): string => (isDrawn(def) ? 'fill-tile' : 'fill-tile-inferred');
