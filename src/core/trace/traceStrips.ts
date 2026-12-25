import { cutStrandIndex, defined, stripIndex } from '../brand.ts';
import { EDGE_UNIT } from '../geometry/numeric.ts';
import type { Join } from '../model/design.ts';
import type { DesignIndex } from '../model/designIndex.ts';
import { Crossings } from './crossings.ts';
import { followStrands } from './followStrand.ts';
import { decideOverUnder, findConflicts } from './overUnder.ts';
import { pairStrandEnds } from './pairEnds.ts';
import { extendedEnds, type Path } from './path.ts';
import { sectionsOfPath } from './sections.ts';
import type { Strip, TracedGroup } from './strip.ts';
import { lengthsOfPath } from './stripLengths.ts';
import type { TileStrands } from './tileStrands.ts';

/**
 * Traces every strip of a surface. They are numbered in the order in which over and under are decided, and that
 * goes by the first strand of each. See decideOverUnder.
 */
export function traceStrips(
  index: DesignIndex,
  joined: readonly Join[],
  tiles: readonly TileStrands[],
  extension: number,
): Pick<TracedGroup, 'strips' | 'conflicts'> {
  const paths = followStrands(tiles, pairStrandEnds(joined, tiles));
  const byId = new Map(tiles.map((tile) => [tile.placed.id, tile]));
  const inSections = paths.map((path) => ({ path, sections: sectionsOfPath(path) }));
  const crossings = new Crossings(index, byId, inSections);
  const { order, startsOver } = decideOverUnder(paths, crossings);
  return {
    strips: order.map((strip, position) =>
      toStrip(
        defined(paths[strip], 'path'),
        position,
        defined(startsOver[strip], 'decision'),
        extension * EDGE_UNIT,
      ),
    ),
    conflicts: findConflicts(crossings, startsOver),
  };
}

function toStrip(path: Path, position: number, startsOver: boolean, extension: number): Strip {
  const { steps, closed } = path;
  return {
    index: stripIndex(position),
    path: steps.map(({ tile, strand, reversed }) => ({
      strand: { tile: tile.placed.id, strand: cutStrandIndex(strand) },
      reversed,
    })),
    closed,
    startsOver,
    extended: extendedEnds(path),
    lengths: lengthsOfPath(path, extension),
  };
}
