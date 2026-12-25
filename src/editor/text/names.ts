import { isRegular, shapeEdges } from '../../core/model/shape.ts';
import type { Motif, TileShape } from '../../core/model/tile.ts';

const REGULAR_NAMES: Readonly<Record<number, string>> = {
  3: 'Triangle',
  4: 'Square',
  5: 'Pentagon',
  6: 'Hexagon',
  7: 'Heptagon',
  8: 'Octagon',
  9: 'Nonagon',
  10: 'Decagon',
  12: 'Dodecagon',
};

/** What to call a tile, which has no name of its own. */
export function tileName(shape: TileShape): string {
  const sides = shapeEdges(shape).length;
  return isRegular(shape) ? (REGULAR_NAMES[sides] ?? `${sides}-gon`) : `${sides}-sided tile`;
}

export const MOTIF_NAMES: Readonly<Record<Motif['kind'], string>> = {
  none: 'No motif',
  star: 'Star',
  rosette: 'Rosette',
  extendedRosette: 'Extended rosette',
  hankin: 'Hankin',
  infer: 'Inferred',
  custom: 'Custom',
};
