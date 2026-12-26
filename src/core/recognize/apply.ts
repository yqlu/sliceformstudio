import type { GroupId, TileDefId } from '../brand.ts';
import { type MovedTile, movedCrop } from '../crop/moveCrop.ts';
import { apply, compose, identity } from '../geometry/space.ts';
import { changeStrips, succeededBy } from '../model/colors.ts';
import type { ColorGroup, Design, ExactGroup } from '../model/design.ts';
import { shapeVertices } from '../model/shape.ts';
import { successorsFrom } from './successors.ts';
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
  const recognized: Design = {
    ...design,
    palette: design.palette.map((def) => readings.get(def.id)?.def ?? def),
    groups: design.groups.map((group) => {
      const rebuilt = exact.get(group.id) ?? group;
      if (rebuilt.kind === 'exact') return rebuilt;
      const moved: MovedTile[] = [];
      const tiles = rebuilt.tiles.map((tile) => {
        const reading = readings.get(tile.def);
        if (!reading) return tile;
        const toGroup = compose(tile.toGroup, reading.toMeasured);
        moved.push({
          before: reading.measured.map((vertex) => apply(tile.toGroup, vertex)),
          after: shapeVertices(reading.shape).map((vertex) => apply(toGroup, vertex)),
        });
        return { ...tile, toGroup };
      });
      return { ...rebuilt, tiles, crop: movedCrop(rebuilt.crop, moved, identity()) };
    }),
  };
  return { ...recognized, colors: renumbered(design, recognized, readings) };
}

/** Motifs can list their strands in another order now. */
function renumbered(
  before: Design,
  after: Design,
  readings: ReadonlyMap<TileDefId, TileReading>,
): readonly ColorGroup[] {
  if (before.colors.length === 0) return before.colors;
  const successorsOn = successorsFrom(before, after, readings);
  return changeStrips(before.colors, (strip) =>
    strip.flatMap((painted) => {
      const successors = successorsOn(painted.tile);
      if (!successors) return [painted];
      const next = successors[painted.strand];
      return next ? [succeededBy(painted, next)] : [];
    }),
  );
}
