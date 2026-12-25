import type { GroupId, TileDefId } from '../brand.ts';
import type { Design, PaintedStrand } from '../model/design.ts';
import { generateStrands } from '../pattern/generate.ts';
import { namedStrips, strandKey } from '../trace/recolor.ts';
import { traceGroup } from '../trace/traceGroup.ts';
import type { TileReading } from './tile.ts';

/**
 * Definitions that lead strips through other strands than before, now that they have exact shapes.
 *
 * In a tile that was typed with rounded numbers, a strand can have its last corner 0.001 px in front of its end. Exactly
 * there, the last piece is gone, and the strand ends in the direction of the piece before. But which strand a strip goes
 * on in depends on the direction. Nothing else about a strand changes enough for that.
 */
export function tilesWithOtherStrips(
  before: Design,
  after: Design,
  readings: ReadonlyMap<TileDefId, TileReading>,
): ReadonlySet<TileDefId> {
  const found = new Set<TileDefId>();
  for (const { id, tiles } of before.groups) {
    const straighter = tiles.map(({ def }) => def).filter((def) => readings.get(def)?.keepsCorners === false);
    if (straighter.length === 0) continue;
    const defOf = new Map(tiles.map((tile) => [tile.id, tile]));
    const successor = (painted: PaintedStrand): PaintedStrand => {
      const tile = defOf.get(painted.tile);
      const next = tile && !tile.ownStrands && readings.get(tile.def)?.successors?.[painted.strand];
      return next ? { ...painted, strand: next.strand } : painted;
    };
    const then = stripNames(before, id, successor);
    const now = stripNames(after, id, (strand) => strand);
    if (then.size === now.size && [...then].every((name) => now.has(name))) continue;
    for (const def of straighter) found.add(def);
  }
  return found;
}

/** Without a crop, which hides strips but doesn't change where they lead. */
function stripNames(
  design: Design,
  group: GroupId,
  rename: (strand: PaintedStrand) => PaintedStrand,
): ReadonlySet<string> {
  const whole: Design = { ...design, crop: { enabled: false, points: [] } };
  const strands = new Map(design.palette.map((def) => [def.id, generateStrands(def)]));
  return new Set(
    namedStrips(traceGroup(whole, group, strands)).map(({ strands: names }) =>
      names
        .map((strand) => strandKey(rename(strand)))
        .sort()
        .join(' '),
    ),
  );
}
