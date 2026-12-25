import { colorGroupId, hexColor } from '../brand.ts';
import { isCropped } from '../crop/crop.ts';
import { mergeSameColors } from '../model/colors.ts';
import type { ColorGroup, Design } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import { traceGroup } from '../trace/traceGroup.ts';
import { findPaintedPieces } from './paintedPieces.ts';
import type { StrandFinder } from './placedStrands.ts';
import type { LegacyDocument } from './schema.ts';

export function importColors(
  { colorMap }: LegacyDocument,
  findStrand: StrandFinder,
  newId: () => string,
): readonly ColorGroup[] {
  const colors = (colorMap ?? []).flatMap(({ color, strips }): readonly ColorGroup[] => {
    const hex = hexColor(color.hex);
    const kept = strips
      .map(({ patternList }) => patternList.flatMap((at) => (at && findStrand(at)) ?? []))
      .filter((strands) => strands.length > 0);
    // Old files list every swatch, most of them without strips.
    if (!hex || kept.length === 0) return [];
    return [{ id: colorGroupId(newId()), color: hex, strips: kept }];
  });
  return mergeSameColors(colors);
}

/** Only a crop line can put pieces of one strand into different strips. */
export function colorsWithParts(design: Design): readonly ColorGroup[] {
  if (design.colors.length === 0 || !isCropped(design)) return design.colors;
  const { surfaces } = indexDesign(design);
  // In the legacy app, what a crop cuts off and nothing holds is a strip too. If it was left out here, its paint would go to
  // another piece of the same strand.
  const traced = surfaces.map(({ groups: [first] }) => traceGroup(design, first, { withScraps: true }));
  return findPaintedPieces(design.colors, traced);
}
