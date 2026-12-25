import { radians } from '../../core/brand.ts';
import { type Affine, rotation } from '../../core/geometry/space.ts';
import type { TileDef } from '../../core/model/tile.ts';

/** How a tile is turned in the palette, and when it comes from there. */
export const turnOf = ({ turn = radians(0) }: TileDef): Affine<'tile', 'group'> => rotation(turn);
