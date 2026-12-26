import { cutStrandIndex, defined, stripIndex } from '../brand.ts';
import { EDGE_UNIT } from '../geometry/numeric.ts';
import type { Join } from '../model/design.ts';
import type { DesignIndex } from '../model/designIndex.ts';
import { Crossings } from './crossings.ts';
import { followStrands } from './followStrand.ts';
import { decideOverUnder, findConflicts } from './overUnder.ts';
import { pairStrandEnds } from './pairEnds.ts';
import type { CroppedPath } from './path.ts';
import { sectionsOfPath } from './sections.ts';
import type { Strip, StripLengths, TracedGroup } from './strip.ts';
import { extendedEnds, isLoose, lengthsOfPath, withExtensions } from './stripLengths.ts';
import type { TileStrands } from './tileStrands.ts';

/**
 * Traces every strip of a surface. They are numbered in the order in which over and under are decided, and that
 * goes by the first strand of each. See decideOverUnder.
 *
 * What a crop cuts off and nothing holds isn't a strip. `withScraps` lists it all the same.
 */
export function traceStrips(
  index: DesignIndex,
  joined: readonly Join[],
  tiles: readonly TileStrands[],
  extension: number,
  withScraps: boolean,
): Pick<TracedGroup, 'strips' | 'conflicts'> {
  const isScrap = ({ path, lengths }: MeasuredPath) =>
    (path.isCut.start || path.isCut.end) && isLoose(path, lengths);
  const found = followStrands(tiles, pairStrandEnds(joined, tiles))
    .map((path): MeasuredPath => ({ path, lengths: lengthsOfPath(path) }))
    .filter((measured) => withScraps || !isScrap(measured));
  const paths = found.map(({ path }) => path);
  const byId = new Map(tiles.map((tile) => [tile.placed.id, tile]));
  const inSections = paths.map((path) => ({ path, sections: sectionsOfPath(path) }));
  const crossings = new Crossings(index, byId, inSections);
  const { order, startsOver } = decideOverUnder(paths, crossings);
  return {
    strips: order.map((strip, position) =>
      toStrip(
        defined(found[strip], 'path'),
        position,
        defined(startsOver[strip], 'decision'),
        extension * EDGE_UNIT,
      ),
    ),
    conflicts: findConflicts(crossings, startsOver),
  };
}

interface MeasuredPath {
  readonly path: CroppedPath;
  readonly lengths: StripLengths;
}

function toStrip(
  { path, lengths }: MeasuredPath,
  position: number,
  startsOver: boolean,
  extension: number,
): Strip {
  const { steps, closed } = path;
  const extended = extendedEnds(path, lengths);
  return {
    index: stripIndex(position),
    path: steps.map(({ tile, strand, reversed }) => ({
      strand: { tile: tile.placed.id, strand: cutStrandIndex(strand) },
      reversed,
    })),
    closed,
    startsOver,
    extended,
    lengths: withExtensions(path, lengths, extended, extension),
  };
}
