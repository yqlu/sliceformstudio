import type { GroupId } from '../../core/brand.ts';
import type { Command } from '../../core/commands/command.ts';
import type { Polygon } from '../../core/geometry/polygon.ts';
import type { Crop, Design } from '../../core/model/design.ts';
import { indexDesign } from '../../core/model/designIndex.ts';
import { type FinishedSize, finishedSize } from '../../core/trace/finishedSize.ts';
import { traceGroup } from '../../core/trace/traceGroup.ts';

export interface CropSwitch {
  /** Whether crops hide something. Off, if all of them only keep their place. */
  readonly isOn: boolean;
  /** Some are on, and some are off. */
  readonly isMixed: boolean;
}

/** null if no group has a crop. */
export function cropSwitch({ groups }: Design): CropSwitch | null {
  const crops = groups.flatMap(({ crop }) => crop ?? []);
  if (crops.length === 0) return null;
  const isOn = crops.some((crop) => crop.isOn);
  return { isOn, isMixed: isOn && !crops.every((crop) => crop.isOn) };
}

/** What turns the crops of all groups on or off, or only that of one. */
export function switchedCrops(
  design: Design,
  isOn: boolean,
  only?: GroupId,
): readonly Extract<Command, { kind: 'setCrop' }>[] {
  const meant = design.groups.filter(({ id }) => !only || id === only);
  const all = meant.flatMap(({ id, crop }) => (crop && crop.isOn !== isOn ? [{ id, crop }] : []));
  // One with links can't be turned on, and that is no reason to leave the others off.
  const possible = isOn ? all.filter(({ id }) => indexDesign(design).links(id).length === 0) : all;
  const changed = possible.length > 0 ? possible : all;
  return changed.map(({ id, crop }) => ({ kind: 'setCrop', group: id, crop: { ...crop, isOn } }));
}

/** How many strips a design would have with other crops. */
export function countStrips(design: Design, crops: ReadonlyMap<GroupId, Crop | null>): number {
  const groups = design.groups.map((group) => {
    const crop = crops.get(group.id);
    return crop === undefined ? group : { ...group, crop };
  });
  const changed = { ...design, groups };
  // Without keeping these traces, because they would take the place of those that the next edit needs.
  const strips = indexDesign(changed).surfaces.map(
    ({ groups: [first] }) => traceGroup(changed, first).strips,
  );
  return strips.reduce((sum, { length }) => sum + length, 0);
}

/** What is left of a group, by itself. */
export interface CroppedPiece {
  readonly strips: number;
  /** In px of the design. null without strips. */
  readonly size: FinishedSize | null;
}

/** What there would be with these corners as the crop of a group, or without one. */
export function pieceWith(design: Design, id: GroupId, corners: Polygon<'group'> | null): CroppedPiece {
  const crop = corners && { corners, isOn: true };
  const groups = design.groups.filter((group) => group.id === id).map((group) => ({ ...group, crop }));
  const alone = { ...design, groups, links: [], colors: [] };
  const traced = traceGroup(alone, id);
  return { strips: traced.strips.length, size: finishedSize(alone, [traced]) };
}
