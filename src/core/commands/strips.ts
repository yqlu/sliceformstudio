import { colorGroupId, err, ok, type Result } from '../brand.ts';
import { isPart, mergeSameColors } from '../model/colors.ts';
import type { ColorGroup, Crop, Design, StripSettings } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import { sameData } from '../model/sameData.ts';
import { snapSettings } from '../model/settings.ts';
import { shapeVertices } from '../model/shape.ts';
import type { CommandError } from './command.ts';
import { hasEdge } from './edges.ts';

/** Refuses points on things that don't exist, instead of leaving them out. */
export function setCrop(design: Design, crop: Crop): Result<Design, CommandError> {
  const index = indexDesign(design);
  const exist = crop.points.every((point) => {
    if (point.kind === 'edgeMidpoint') return hasEdge(index, point.edge);
    if (!index.hasTile(point.tile)) return false;
    return (
      point.kind === 'center' || shapeVertices(index.tile(point.tile).def.shape)[point.vertex] !== undefined
    );
  });
  return exist ? ok({ ...design, crop }) : err({ kind: 'notFound' });
}

/** Groups that got the same color become one. */
export function setColors(
  design: Design,
  colors: readonly ColorGroup[],
  newId: () => string,
): Result<Design, CommandError> {
  const index = indexDesign(design);
  const exist = colors
    .flatMap((color) => color.strips.flat())
    .every(
      ({ tile, strand, part = [0, 1] }) =>
        index.hasTile(tile) && Number.isInteger(strand) && strand >= 0 && isPart(part),
    );
  if (!exist) return err({ kind: 'notFound' });
  const seen = new Set<string>();
  const distinct = mergeSameColors(colors).map((color) => {
    const id = seen.has(color.id) ? colorGroupId(newId()) : color.id;
    seen.add(id);
    return { ...color, id };
  });
  return ok(sameData(distinct, design.colors) ? design : { ...design, colors: distinct });
}

/** Values are kept within the ranges of the sliders, but can lie between their steps. */
export function setSettings(design: Design, changes: Partial<StripSettings>): Design {
  const settings = snapSettings({ ...design.settings, ...changes });
  return sameData(settings, design.settings) ? design : { ...design, settings };
}
