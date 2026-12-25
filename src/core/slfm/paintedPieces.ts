import type { ColorGroup, PaintedStrand, StrandRef } from '../model/design.ts';
import { byStrand, type NamedStrip, namedStrips, strandKey } from '../trace/recolor.ts';
import type { TracedGroup } from '../trace/strip.ts';

type Names = readonly PaintedStrand[];

/**
 * Adds which part of each strand was painted, given the strips of the design as it is in the file.
 *
 * Files list the strands of a painted strip, but not which piece of a strand if a crop line cut it. If the
 * pieces are in different strips, the painted one is the strip that has the other strands on the list too. Only
 * strips that are nothing but pieces of the same strands can't be told apart. Then the first of them counts.
 */
export function findPaintedPieces(
  colors: readonly ColorGroup[],
  traced: readonly TracedGroup[],
): readonly ColorGroup[] {
  const strips = traced.flatMap(namedStrips);
  const piecesOf = byStrand(
    strips.flatMap((strip) => strip.strands.map((strand) => ({ strand, of: strip }))),
  );
  const stripsOn = (strand: StrandRef) => [...new Set(piecesOf(strand).map(({ of }) => of))];
  const known = new Set<NamedStrip>();

  const paintedStrips = (listed: Names): ReadonlySet<NamedStrip> => {
    const certain = listed.map(stripsOn).filter((found) => found.length === 1);
    if (certain.length > 0) return new Set(certain.flat());
    const candidates = new Set(listed.flatMap(stripsOn).filter((strip) => !known.has(strip)));
    return new Set(mostAlike([...candidates], listed));
  };
  const withParts = (listed: Names): Names => {
    const painted = paintedStrips(listed);
    for (const strip of painted) known.add(strip);
    return [...new Map(listed.map((strand) => [strandKey(strand), strand])).values()].flatMap((strand) => {
      const pieces = piecesOf(strand);
      // A strand that was cropped away keeps its color, in case the crop is removed.
      if (pieces.length === 0) return [strand];
      return pieces.filter(({ of }) => painted.has(of)).map((piece) => piece.strand);
    });
  };
  return colors.flatMap((color): readonly ColorGroup[] => {
    const found = color.strips.map(withParts).filter((strip) => strip.length > 0);
    return found.length > 0 ? [{ ...color, strips: found }] : [];
  });
}

/** The strip with the most strands that are on the list, and then with the fewest that are not. */
function mostAlike(strips: readonly NamedStrip[], listed: Names): readonly NamedStrip[] {
  const others = ({ strands }: NamedStrip) => {
    const left = strands.map(strandKey);
    for (const key of listed.map(strandKey)) {
      const at = left.indexOf(key);
      if (at >= 0) left.splice(at, 1);
    }
    return left.length;
  };
  return strips
    .map((strip) => ({ strip, alike: strip.strands.length - others(strip), others: others(strip) }))
    .sort((a, b) => b.alike - a.alike || a.others - b.others)
    .slice(0, 1)
    .map(({ strip }) => strip);
}
