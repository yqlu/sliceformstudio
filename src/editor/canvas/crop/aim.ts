import { assertNever, type GroupId } from '../../../core/brand.ts';
import { type CropSpot, cropSpots } from '../../../core/crop/cropSpots.ts';
import { type Picked, withoutCorner, withPoint } from '../../../core/crop/pick.ts';
import { vertexMean } from '../../../core/geometry/polygon.ts';
import { apply, type Point } from '../../../core/geometry/space.ts';
import { distance, midpoint } from '../../../core/geometry/vector.ts';
import type { Group } from '../../../core/model/design.ts';
import type { DesignIndex } from '../../../core/model/designIndex.ts';
import { shapeEdges, shapeVertices } from '../../../core/model/shape.ts';
import type { TileShape } from '../../../core/model/tile.ts';
import { APART } from '../../../core/tolerances.ts';
import type { CanvasTarget } from '../targets.ts';

/** What the tool for crops is about to do. `next` is what there is after it. */
export type CropAim =
  /** A click makes the crop reach this far. `at` is null for a button that picks several points. */
  | { readonly does: 'add'; readonly at: Point<'group'> | null; readonly next: Picked }
  /** A click takes this corner away. */
  | { readonly does: 'remove'; readonly at: Point<'group'>; readonly next: Picked }
  /** A corner on its way to another point. */
  | { readonly does: 'move'; readonly at: Point<'group'>; readonly next: Picked };

/** Shapes never change, so where the tiles of a list are never does either. */
const knownSpots = new WeakMap<Group['tiles'], readonly CropSpot[]>();

/** The places that a crop of this group can have corners at. */
export function spotsOf(index: DesignIndex, group: GroupId): readonly CropSpot[] {
  const { tiles } = index.group(group);
  const spots = knownSpots.get(tiles) ?? cropSpots(index, group);
  knownSpots.set(tiles, spots);
  return spots;
}

/** The place that something on the canvas stands for: the center of a tile, the middle of an edge, or a corner. */
export function spotOf(index: DesignIndex, group: GroupId, target: CanvasTarget): Point<'group'> | null {
  const { def, toGroup } = index.tile(target.kind === 'edge' ? target.edge.tile : target.tile);
  const place = placeOf(def.shape, target);
  if (!place) return null;
  const at = apply(toGroup, place);
  // Tiles side by side can be up to a pixel apart. Only one of them counts.
  return spotsOf(index, group).find((spot) => distance(spot.at, at) < APART)?.at ?? at;
}

function placeOf(shape: TileShape, target: CanvasTarget): Point<'tile'> | undefined {
  switch (target.kind) {
    case 'tile':
      return vertexMean(shapeVertices(shape));
    case 'edge': {
      const edge = shapeEdges(shape)[target.edge.edge];
      return edge && midpoint(edge);
    }
    case 'vertex':
      return shapeVertices(shape)[target.vertex];
    default:
      return assertNever(target);
  }
}

/** What a click does at a corner or a spot. null for what wouldn't change anything. */
export function aimAt(picked: Picked, at: Point<'group'>): CropAim | null {
  const corner = picked.find((other) => distance(other, at) < APART);
  if (corner) return { does: 'remove', at: corner, next: withoutCorner(picked, corner) };
  const next = withPoint(picked, at);
  return next && { does: 'add', at, next };
}

/** A group with links can't be cropped, so there is nothing to pick. */
export const canBeCropped = (index: DesignIndex, group: GroupId): boolean => index.links(group).length === 0;
