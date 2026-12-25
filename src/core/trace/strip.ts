import type { CutStrandIndex, GroupId, StripIndex, TileId } from '../brand.ts';
import type { Point } from '../geometry/space.ts';
import type { Strand } from '../pattern/strand.ts';

/**
 * Outer array: split at creases. Inner array: split at slits. Also the JSON strip input format.
 * Closed strips start at a crease or slit and go round to it again. Then they repeat their first segment, or
 * only its first length if they have no other segments, as a tab to glue the loop shut.
 */
export type StripLengths = readonly (readonly number[])[];

export interface CutStrandRef {
  readonly tile: TileId;
  readonly strand: CutStrandIndex;
}

/** A chain of strands across joined tiles, which is one piece of paper. */
export interface Strip {
  /** Restarts at 0 on each surface. */
  readonly index: StripIndex;
  readonly path: readonly { readonly strand: CutStrandRef; readonly reversed: boolean }[];
  readonly closed: boolean;
  /** At its first crossing from the start of its path on. It takes turns from there. */
  readonly startsOver: boolean;
  /** If the strip ends just behind its last crossing, the extension makes its last length longer. */
  readonly extended: { readonly start: boolean; readonly end: boolean };
  readonly lengths: StripLengths;
}

/** The strips of a group and of everything that is linked to it. */
export interface TracedGroup {
  /** The first group of the surface. It names all of it, and places on it are in the coordinates of this group. */
  readonly group: GroupId;
  readonly strips: readonly Strip[];
  /**
   * What strip paths refer to: each tile's strands after merging nearly parallel segments and cropping, with all of
   * their crossings. Where a strip bounces from one strand into another, both ends still say that they cross.
   */
  readonly strands: ReadonlyMap<TileId, readonly Strand[]>;
  /** Places where strips cross that are on the same level, so the paper can't be put together there. */
  readonly conflicts: readonly Point<'group'>[];
}

/** The visible parts of a strip as closed polygons, with the strips that pass over it cut out. */
export type StripOutline = readonly (readonly Point<'group'>[])[];

export interface CutLine {
  readonly kind: 'slit' | 'crease' | 'outline';
  readonly from: Point<'sheet'>;
  readonly to: Point<'sheet'>;
}
