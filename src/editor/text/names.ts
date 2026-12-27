import type { TileDefId } from '../../core/brand.ts';
import type { Cut, Seam } from '../../core/commands/seam.ts';
import type { Gap } from '../../core/gap/gaps.ts';
import type { Design } from '../../core/model/design.ts';
import { isRegular, shapeEdges } from '../../core/model/shape.ts';
import type { Motif, TileDef, TileShape } from '../../core/model/tile.ts';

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

/** What to call a tile of this shape. */
export function tileName(shape: TileShape): string {
  const sides = shapeEdges(shape).length;
  return isRegular(shape) ? (REGULAR_NAMES[sides] ?? `${sides}-gon`) : `${sides}-sided tile`;
}

/** What to call the tiles of a design, which have no names of their own. Those that would be called the same are numbered. */
export function tileNames({ palette }: Pick<Design, 'palette'>): ReadonlyMap<TileDefId, string> {
  const named = palette.map(({ id, shape }) => ({ id, name: tileName(shape) }));
  return new Map(
    named.map(({ id, name }): [TileDefId, string] => {
      const same = named.filter((other) => other.name === name).map((other) => other.id);
      return [id, same.length > 1 ? `${name} ${same.indexOf(id) + 1}` : name];
    }),
  );
}

/** What to call one of them. Without a number if it isn't in the design any more. */
export const tileNameIn = (design: Pick<Design, 'palette'>, { id, shape }: TileDef): string =>
  tileNames(design).get(id) ?? tileName(shape);

/** What a group is. `others` are the groups that links connect it to, which are copied with it. */
export function groupLabel(tiles: number, others: number): string {
  const own = tiles === 1 ? '1 tile' : `Group of ${tiles} tiles`;
  if (others === 0) return own;
  return `${own}, joined to ${others === 1 ? 'another group' : `${others} other groups`}`;
}

export const gapName = ({ edges }: Gap): string => `Gap with ${edges.length} sides`;

/** What a seam makes of a group, such as "12 and 1 tiles". */
export function partsLabel({ parts }: Seam): string {
  const sizes = parts.map(({ size }) => size);
  if (sizes.length > 3) return `${sizes.length} parts`;
  return `${sizes.slice(0, -1).join(', ')} and ${sizes.at(-1)} tiles`;
}

export const SPLITS = 'Splits the group into ';

export function seamLabel(cut: Cut, seam: Seam | null): string {
  if (seam) return `${SPLITS}${partsLabel(seam)}`;
  return cut.kind === 'around'
    ? 'These are all tiles of the group'
    : 'No seam runs through all of these edges';
}

/** For the pencils. */
export const editMotifLabel = (name: string): string => `Edit the motif of the ${name.toLowerCase()}`;

export const MOTIF_NAMES: Readonly<Record<Motif['kind'], string>> = {
  none: 'No motif',
  star: 'Star',
  rosette: 'Rosette',
  extendedRosette: 'Extended rosette',
  hankin: 'Hankin rays',
  infer: 'Inferred',
  custom: 'Custom',
};
