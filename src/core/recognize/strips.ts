import type { GroupId, TileDefId } from '../brand.ts';
import { cropRegion } from '../crop/crop.ts';
import type { Design } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import { generateStrands } from '../pattern/generate.ts';
import { namedStrips, strandKey } from '../trace/recolor.ts';
import { traceGroup } from '../trace/traceGroup.ts';
import { isCorrected } from './shape.ts';
import type { TileReading } from './tile.ts';

type Readings = ReadonlyMap<TileDefId, TileReading>;

/**
 * Definitions that lead strips through other strands than before, now that their shapes are corrected.
 *
 * Across an edge, a strip goes on in the strand with the angle that is the nearest to its own. If it comes in at right
 * angles and two strands start there that are mirror images of each other, rounding decides. No real design is known that
 * has this, but its strips would lose their colors.
 */
export function tilesWithOtherStrips(
  before: Design,
  after: Design,
  readings: Readings,
): ReadonlySet<TileDefId> {
  // What a crop hides doesn't change where strips lead.
  const uncropped = (design: Design): Design => ({ ...design, crop: { enabled: false, points: [] } });
  const [then, now] = [uncropped(before), uncropped(after)];
  return new Set(
    before.groups.flatMap(({ id, tiles }) => {
      const corrected = tiles
        .map(({ def }) => def)
        .filter((def) => {
          const reading = readings.get(def);
          return reading && isCorrected(reading);
        });
      return corrected.length === 0 || hasSameStrips(then, now, id, readings) ? [] : corrected;
    }),
  );
}

/** Whether a crop leaves the same strands of every strip. */
export const cropsTheSame = (before: Design, after: Design, readings: Readings): boolean =>
  !cropRegion(indexDesign(before)) ||
  before.groups.every(({ id }) => hasSameStrips(before, after, id, readings));

function hasSameStrips(before: Design, after: Design, group: GroupId, readings: Readings): boolean {
  const { tiles } = indexDesign(before).group(group);
  const successorsOn = new Map(
    tiles.map(({ id, def, ownStrands }) => [id, ownStrands ? null : readings.get(def)?.successors]),
  );
  const nameBefore: NameStrand = (painted) => {
    const next = successorsOn.get(painted.tile)?.[painted.strand];
    return strandKey(next ? { ...painted, strand: next.strand } : painted);
  };
  return stripNames(before, group, nameBefore).join() === stripNames(after, group, strandKey).join();
}

type NameStrand = typeof strandKey;

/** Each strip by the strands it runs through, whatever the order. */
function stripNames(design: Design, group: GroupId, nameOf: NameStrand): readonly string[] {
  const strands = new Map(design.palette.map((def) => [def.id, generateStrands(def)]));
  return namedStrips(traceGroup(design, group, strands))
    .map((strip) => strip.strands.map(nameOf).sort().join(' '))
    .sort();
}
