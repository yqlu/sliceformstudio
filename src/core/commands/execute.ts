import { assertNever, ok, type Result } from '../brand.ts';
import type { Design } from '../model/design.ts';
import { breakEdge } from './breakEdge.ts';
import type { Command, CommandError } from './command.ts';
import { bringToFront, clearCanvas, copyGroup, deleteGroup, placeTile, transformGroup } from './groups.ts';
import { inferMotifs } from './infer.ts';
import { joinEdges } from './joinEdges.ts';
import { joinTouching } from './joinTouching.ts';
import { setMotifs } from './motifs.ts';
import { setColors, setCrop, setSettings } from './strips.ts';
import { addTileDef, deleteTileDef, duplicateTileDef } from './tileDefs.ts';

/** One after the other. If one is refused, none counts. */
export function executeAll(
  design: Design,
  commands: readonly Command[],
  newId: () => string,
): Result<Design, CommandError> {
  let result: Result<Design, CommandError> = ok(design);
  for (const command of commands) {
    if (!result.ok) break;
    result = execute(result.value, command, newId);
  }
  return result;
}

/** `newId` must return a different string each time. */
export function execute(design: Design, command: Command, newId: () => string): Result<Design, CommandError> {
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
    case 'setView':
      return ok({ ...design, view: command.view });
    default:
      return assertNever(command);
  }
}
