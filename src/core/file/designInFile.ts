import type { Design, PaintedStrand } from '../model/design.ts';
import { withIdsByPlace } from './ids.ts';

/**
 * How files have a design: without ids, because everything is named by its place in its list, and with short paint. With
 * the names of the fields at every strand, paint would be most of a painted file.
 */
export function designInFile(design: Design) {
  const named = withIdsByPlace(design);
  return {
    ...named,
    palette: named.palette.map(withoutId),
    groups: named.groups.map((group) => ({ ...withoutId(group), tiles: group.tiles.map(withoutId) })),
    colors: named.colors.map((color) => ({
      ...withoutId(color),
      strips: color.strips.map((strip) => strip.map(shortened)),
    })),
  };
}

function withoutId<T extends { readonly id: string }>({ id, ...others }: T): Omit<T, 'id'> {
  return others;
}

/** `["0.2",5]`, or `["0.2",5,0,0.4]` if only that part of the strand is painted. */
const shortened = ({
  tile,
  strand,
  part = [],
}: Omit<PaintedStrand, 'part'> & { part?: readonly number[] }) => [tile, strand, ...part];
