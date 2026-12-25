import type { GroupId, TileDefId } from '../brand.ts';
import { type MovedTile, movedCrop } from '../crop/moveCrop.ts';
import { type Affine, apply, compose, identity, invert } from '../geometry/space.ts';
import { changeStrips, succeededBy } from '../model/colors.ts';
import type { ColorGroup, Design, ExactGroup } from '../model/design.ts';
import { shapeVertices } from '../model/shape.ts';
import type { StrandSpec } from '../model/tile.ts';
import type { TileReading } from './tile.ts';

/**
 * Changes tile definitions to what they were read as, and everything that depends on their frames and on the order of
 * their strands. `exact` has the groups with new positions. The others keep theirs.
 */
export function withExactTiles(
  design: Design,
  readings: ReadonlyMap<TileDefId, TileReading>,
  exact: ReadonlyMap<GroupId, ExactGroup>,
): Design {
  const inFrame = <T extends { readonly def: TileDefId; readonly ownStrands?: readonly StrandSpec[] }>(
    tile: T,
  ): T => {
    const toMeasured = readings.get(tile.def)?.toMeasured;
    if (!tile.ownStrands || !toMeasured) return tile;
    return { ...tile, ownStrands: movedStrands(tile.ownStrands, toMeasured) };
  };
  return {
    ...design,
    palette: design.palette.map((def) => readings.get(def.id)?.def ?? def),
    groups: design.groups.map((group) => {
      const rebuilt = exact.get(group.id) ?? group;
      if (rebuilt.kind === 'exact') return { ...rebuilt, tiles: rebuilt.tiles.map(inFrame) };
      const moved: MovedTile[] = [];
      const tiles = rebuilt.tiles.map((tile) => {
        const reading = readings.get(tile.def);
        if (!reading) return inFrame(tile);
        const toGroup = compose(tile.toGroup, reading.toMeasured);
        moved.push({
          before: reading.measured.map((vertex) => apply(tile.toGroup, vertex)),
          after: shapeVertices(reading.shape).map((vertex) => apply(toGroup, vertex)),
        });
        return inFrame({ ...tile, toGroup });
      });
      return { ...rebuilt, tiles, crop: movedCrop(rebuilt.crop, moved, identity()) };
    }),
    colors: renumbered(design, readings),
  };
}

/** Strands that a tile has of its own, in the frame of its exact shape. */
function movedStrands(
  strands: readonly StrandSpec[],
  toMeasured: Affine<'tile', 'tile'>,
): readonly StrandSpec[] {
  const toExact = invert(toMeasured);
  return strands.map(({ path, ...strand }) => ({
    ...strand,
    path:
      path.kind === 'absolute'
        ? { ...path, points: path.points.map((point) => apply(toExact, point)) }
        : path,
  }));
}

/** Strands that belong to one placed tile keep their order. Those of a motif can have another one now. */
function renumbered(
  { colors, groups }: Design,
  readings: ReadonlyMap<TileDefId, TileReading>,
): readonly ColorGroup[] {
  if (colors.length === 0) return colors;
  const successorsOn = new Map(
    groups.flatMap(({ tiles }) =>
      tiles.map(
        ({ id, def, ownStrands }) => [id, ownStrands ? null : readings.get(def)?.successors] as const,
      ),
    ),
  );
  return changeStrips(colors, (strip) =>
    strip.flatMap((painted) => {
      const successors = successorsOn.get(painted.tile);
      if (!successors) return [painted];
      const next = successors[painted.strand];
      return next ? [succeededBy(painted, next)] : [];
    }),
  );
}
