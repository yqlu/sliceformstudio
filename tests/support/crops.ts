import { assertNever, defined, type TileId } from '../../src/core/brand.ts';
import type { Command } from '../../src/core/commands/command.ts';
import { cropGroups } from '../../src/core/crop/cropGroups.ts';
import type { Polygon } from '../../src/core/geometry/polygon.ts';
import { apply, type Point } from '../../src/core/geometry/space.ts';
import { midpoint } from '../../src/core/geometry/vector.ts';
import type { Design, EdgeRef } from '../../src/core/model/design.ts';
import { type DesignIndex, indexDesign, type PlacedTile } from '../../src/core/model/designIndex.ts';
import { shapeEdges, shapeVertices } from '../../src/core/model/shape.ts';

/** A place that a crop can have a corner at, by the tile that has it. */
export type SpotRef =
  | { readonly kind: 'vertex'; readonly tile: TileId; readonly vertex: number }
  | { readonly kind: 'edgeMidpoint'; readonly edge: EdgeRef }
  | { readonly kind: 'center'; readonly tile: TileId };

export function spotAt(index: DesignIndex, spot: SpotRef): Point<'canvas'> {
  const tile = index.tile(spot.kind === 'edgeMidpoint' ? spot.edge.tile : spot.tile);
  return apply(index.toCanvas(tile), placeInTile(tile, spot));
}

function placeInTile({ def: { shape } }: PlacedTile, spot: SpotRef): Point<'tile'> {
  switch (spot.kind) {
    case 'vertex':
      return defined(shapeVertices(shape)[spot.vertex], 'vertex');
    case 'edgeMidpoint':
      return midpoint(defined(shapeEdges(shape)[spot.edge.edge], 'edge'));
    case 'center':
      return { x: 0, y: 0 };
    default:
      return assertNever(spot);
  }
}

export const uncropped = (design: Design): Design => ({
  ...design,
  groups: design.groups.map((group) => ({ ...group, crop: null })),
});

/** With one crop for all groups, as in files of the legacy app. */
export function cropped(design: Design, spots: readonly SpotRef[], isOn = true): Design {
  const { groups } = uncropped(design);
  const index = indexDesign(design);
  return {
    ...design,
    groups: cropGroups(
      groups,
      spots.map((spot) => spotAt(index, spot)),
      isOn,
    ),
  };
}

/** What gives a design these crops. */
export const cropCommands = ({ groups }: Design): readonly Command[] =>
  groups.map(({ id, crop }) => ({ kind: 'setCrop', group: id, crop }));

/** The crop of the first group, on the canvas. null if it isn't cropped. */
export function regionOf({ groups: [group] }: Design): Polygon<'canvas'> | null {
  if (!group?.crop?.isOn) return null;
  return group.crop.corners.map((corner) => apply(group.toCanvas, corner));
}
