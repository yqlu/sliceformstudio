import type { GroupId } from '../../core/brand.ts';
import type { Command } from '../../core/commands/command.ts';
import type { Crop, Design } from '../../core/model/design.ts';
import { indexDesign } from '../../core/model/designIndex.ts';
import { traceGroup } from '../../core/trace/traceGroup.ts';

/** Whether crops hide something. Off, if all of them only keep their place. null if no group has one. */
export function cropSwitch({ groups }: Design): 'on' | 'off' | null {
  const crops = groups.flatMap(({ crop }) => crop ?? []);
  if (crops.length === 0) return null;
  return crops.some(({ isOn }) => isOn) ? 'on' : 'off';
}

/** What turns the crops of all groups on or off. */
export function switchedCrops(
  design: Design,
  isOn: boolean,
): readonly Extract<Command, { kind: 'setCrop' }>[] {
  const all = design.groups.flatMap(({ id, crop }) => (crop && crop.isOn !== isOn ? [{ id, crop }] : []));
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
