import { type Affine, rotation } from '../../core/geometry/space.ts';
import type { TileDef } from '../../core/model/tile.ts';
import { uprightTurn } from '../../core/model/upright.ts';

/** How a tile is turned in the palette, and when it comes from there. */
export const turnOf = (def: TileDef): Affine<'tile', 'group'> => rotation(uprightTurn(def));
