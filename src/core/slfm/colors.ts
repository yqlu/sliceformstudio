import { colorGroupId, hexColor } from '../brand.ts';
import { cropRegion } from '../crop/crop.ts';
import { mergeSameColors } from '../model/colors.ts';
import type { ColorGroup, Design } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import { generateStrands } from '../pattern/generate.ts';
import { traceGroup } from '../trace/traceGroup.ts';
import type { StrandFinder } from './groups.ts';
import { findPaintedPieces } from './paintedPieces.ts';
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
    return [{ id: colorGroupId(newId()), color: hex, name: color.name ?? hex, strips: kept }];
  });
  return mergeSameColors(colors);
}

/** Only a crop line can put pieces of one strand into different strips. */
export function colorsWithParts(design: Design): readonly ColorGroup[] {
  if (design.colors.length === 0 || !cropRegion(indexDesign(design))) return design.colors;
  const strands = new Map(design.palette.map((def) => [def.id, generateStrands(def)]));
  const traced = design.groups.map(({ id }) => traceGroup(design, id, strands));
  return findPaintedPieces(design.colors, traced);
}
