import type { Affine, Point } from '../geometry/space.ts';
import type { CropPoint } from '../model/design.ts';
import type { DesignIndex } from '../model/designIndex.ts';
import type { TileShape } from '../model/tile.ts';
import type { Strand } from '../pattern/strand.ts';

/** Corners of the convex hull, in order. */
export interface CropRegion {
  readonly hull: readonly Point<'canvas'>[];
}

export function cropPointPosition(_index: DesignIndex, _point: CropPoint): Point<'canvas'> {
  throw new Error('Not implemented');
}

/** null when cropping is off or fewer than 3 points span the hull. */
export function cropRegion(_index: DesignIndex): CropRegion | null {
  throw new Error('Not implemented');
}

/** Drops strands outside the region and cuts those that cross its border. */
export function cropStrands(
  _strands: readonly Strand[],
  _shape: TileShape,
  _toCanvas: Affine<'tile', 'canvas'>,
  _region: CropRegion,
): readonly Strand[] {
  throw new Error('Not implemented');
}
