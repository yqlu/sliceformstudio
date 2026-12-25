import { assertNever, ok, type Result } from '../brand.ts';
import { cropRegion } from '../crop/crop.ts';
import type { Design } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import { sameData } from '../model/sameData.ts';
import { settleColors, withHiddenApart } from '../trace/settleColors.ts';
import { breakEdge } from './breakEdge.ts';
import type { Command, CommandError } from './command.ts';
import { bringToFront, clearCanvas, copyGroup, deleteGroup, placeTile, transformGroup } from './groups.ts';
import { inferMotifs } from './infer.ts';
import { joinEdges } from './joinEdges.ts';
import { joinTouching } from './joinTouching.ts';
import { setMotifs } from './motifs.ts';
import { setColors, setCrop, setSettings } from './strips.ts';
import { addTileDef, deleteTileDef, duplicateTileDef } from './tileDefs.ts';

/**
 * One after the other. If one is refused, none counts. In the end, each strip has one color again, whatever the edit was.
 */
export function executeAll(
  design: Design,
  commands: readonly Command[],
  newId: () => string,
): Result<Design, CommandError> {
  if (commands.length === 0) return ok(design);
  const { design: before, hidden } = withHiddenApart(design);
  let result: Result<Design, CommandError> = ok(before);
  for (const command of commands) {
    if (!result.ok) return result;
    result = change(result.value, command, newId);
  }
  if (!result.ok) return result;
  const after = result.value;
  const { colors } = hasSameStrips(before, after) ? design : settleColors(after, hidden);
  const settled = { ...after, colors: sameData(colors, design.colors) ? design.colors : colors };
  return ok(isSame(settled, design) ? design : settled);
}

const isSame = (a: Design, b: Design): boolean =>
  a.palette === b.palette &&
  a.groups === b.groups &&
  a.crop === b.crop &&
  a.colors === b.colors &&
  a.settings === b.settings;

/** Whether nothing has changed besides the order of the groups and, if no crop goes along, their places. */
function hasSameStrips(a: Design, b: Design): boolean {
  if (a.palette !== b.palette || a.crop !== b.crop || a.colors !== b.colors) return false;
  if (a.groups === b.groups) return true;
  if (a.groups.length !== b.groups.length) return false;
  const isCropped = cropRegion(indexDesign(a)) !== null;
  const before = new Map(a.groups.map((group) => [group.id, group]));
  return b.groups.every((group) => {
    const old = before.get(group.id);
    if (!old || old === group) return old !== undefined;
    return !isCropped && sameData({ ...old, toCanvas: null }, { ...group, toCanvas: null });
  });
}

/** `newId` must return a different string each time. */
export const execute = (
  design: Design,
  command: Command,
  newId: () => string,
): Result<Design, CommandError> => executeAll(design, [command], newId);

function change(design: Design, command: Command, newId: () => string): Result<Design, CommandError> {
  switch (command.kind) {
    case 'addTileDef':
      return ok(addTileDef(design, command.def, newId));
    case 'duplicateTileDef':
      return duplicateTileDef(design, command.def, newId);
    case 'deleteTileDef':
      return deleteTileDef(design, command.def);
    case 'setMotifs':
      return setMotifs(design, command.motifs);
    case 'inferMotifs':
      return inferMotifs(design);
    case 'placeTile':
      return placeTile(design, command.def, command.at, newId);
    case 'transformGroup':
      return transformGroup(design, command.group, command.toCanvas);
    case 'bringToFront':
      return bringToFront(design, command.group);
    case 'copyGroup':
      return copyGroup(design, command.group, newId);
    case 'deleteGroup':
      return deleteGroup(design, command.group);
    case 'clearCanvas':
      return ok(clearCanvas(design));
    case 'joinEdges':
      return joinEdges(design, command, newId);
    case 'breakEdge':
      return breakEdge(design, command.edge, newId);
    case 'joinTouching':
      return ok(joinTouching(design));
    case 'setCrop':
      return setCrop(design, command.crop);
    case 'setColors':
      return setColors(design, command.colors, newId);
    case 'setSettings':
      return ok(setSettings(design, command.settings));
    default:
      return assertNever(command);
  }
}
