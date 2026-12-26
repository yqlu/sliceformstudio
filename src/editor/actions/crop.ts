import type { GroupId } from '../../core/brand.ts';
import type { Design } from '../../core/model/design.ts';
import { sameData } from '../../core/model/sameData.ts';
import { selectionOf } from '../store/editorState.ts';
import { editorStore } from '../store/editorStore.ts';
import { switchedCrops } from '../tracing/crops.ts';
import { openTool } from './tools.ts';

/**
 * For all groups that have a crop, or only for one. Right after the other way round, this is as if nobody had touched the
 * switch. Otherwise a look without the crop could cost paint, because pieces of a strip that are together for a moment have to
 * agree on a color.
 */
export function switchCrops(isOn: boolean, only?: GroupId): void {
  const { design, past, draft, run, undo } = editorStore.getState();
  const before = past.at(-1);
  if (before && !draft?.undo && isOnlySwitched(design, before, isOn, only)) undo();
  else run(switchedCrops(design, isOn, only));
}

/** Whether another design is the same but for these crops, which are all on or all off there, and for its paint. */
function isOnlySwitched(design: Design, other: Design, isOn: boolean, only?: GroupId): boolean {
  if (design.palette !== other.palette || design.links !== other.links) return false;
  if (design.settings !== other.settings || design.groups.length !== other.groups.length) return false;
  return design.groups.every((group) => {
    const isMeant = !only || group.id === only;
    const crop = group.crop && isMeant ? { ...group.crop, isOn } : group.crop;
    return sameData(
      { ...group, crop },
      other.groups.find(({ id }) => id === group.id),
    );
  });
}

/** Opens the tool with a group that has a crop, if possible the one that is selected. */
export function changeCrop(): void {
  const { design, select, ...state } = editorStore.getState();
  const selection = selectionOf(state);
  const cropped = design.groups.filter(({ crop }) => crop);
  const selected = selection.kind === 'group' && cropped.find(({ id }) => id === selection.group);
  const group = selected || cropped.toSorted((a, b) => b.tiles.length - a.tiles.length)[0];
  if (group) select({ kind: 'group', group: group.id });
  openTool('crop');
}

export const removeCrop = (group: GroupId): void => {
  editorStore.getState().run({ kind: 'setCrop', group, crop: null });
};
