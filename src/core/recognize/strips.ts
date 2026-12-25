import type { TileDefId } from '../brand.ts';
import { isCropped } from '../crop/crop.ts';
import type { Design } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import type { Surface } from '../model/surface.ts';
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
  const uncropped = (design: Design): Design => ({
    ...design,
    groups: design.groups.map((group) => ({ ...group, crop: null })),
  });
  const [then, now] = [uncropped(before), uncropped(after)];
  return new Set(
    indexDesign(before).surfaces.flatMap((surface) => {
      const corrected = tilesOf(before, surface)
        .map(({ def }) => def)
        .filter((def) => {
          const reading = readings.get(def);
          return reading && isCorrected(reading);
        });
      return corrected.length === 0 || hasSameStrips(then, now, surface, readings) ? [] : corrected;
    }),
  );
}

/** Whether a crop leaves the same strands of every strip. */
export const cropsTheSame = (before: Design, after: Design, readings: Readings): boolean =>
  !isCropped(before) ||
  indexDesign(before).surfaces.every((surface) => hasSameStrips(before, after, surface, readings));

const tilesOf = (design: Design, { groups }: Surface) =>
  groups.flatMap((id) => indexDesign(design).tiles(id)).map(({ tile }) => tile);

function hasSameStrips(before: Design, after: Design, surface: Surface, readings: Readings): boolean {
  const successorsOn = new Map(
    tilesOf(before, surface).map(({ id, def, ownStrands }) => [
      id,
      ownStrands ? null : readings.get(def)?.successors,
    ]),
  );
  const nameBefore: NameStrand = (painted) => {
    const next = successorsOn.get(painted.tile)?.[painted.strand];
    return strandKey(next ? { ...painted, strand: next.strand } : painted);
  };
  return stripNames(before, surface, nameBefore).join() === stripNames(after, surface, strandKey).join();
}

type NameStrand = typeof strandKey;

/** Each strip by the strands it runs through, whatever the order. */
function stripNames(design: Design, { groups: [first] }: Surface, nameOf: NameStrand): readonly string[] {
  const strands = new Map(design.palette.map((def) => [def.id, generateStrands(def)]));
  return namedStrips(traceGroup(design, first, strands))
    .map((strip) => strip.strands.map(nameOf).sort().join(' '))
    .sort();
}
