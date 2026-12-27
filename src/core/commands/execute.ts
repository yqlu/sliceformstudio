import { assertNever, ok } from '../brand.ts';
import type { Design } from '../model/design.ts';
import { sameData } from '../model/sameData.ts';
import { settleColors, withHiddenApart } from '../trace/settleColors.ts';
import { breakEdge, breakSeam } from './breakEdge.ts';
import type { Command, CropChange, Outcome } from './command.ts';
import { bringToFront, clearCanvas, copyGroup, deleteGroup, placeTile, transformGroup } from './groups.ts';
import { joinEdges } from './joinEdges.ts';
import { joinTouching } from './joinTouching.ts';
import { linkEdges } from './linkEdges.ts';
import { setMotifs } from './motifs.ts';
import { moveColors } from './moveColors.ts';
import { setCrop } from './setCrop.ts';
import { setColors, setSettings } from './strips.ts';
import { addTileDef, deleteTileDef, duplicateTileDef } from './tileDefs.ts';

/** One after the other. If one is refused, none counts. In the end, each strip has one color again, see `docs/paint-rules.md`. */
export function executeAll(design: Design, commands: readonly Command[], newId: () => string): Outcome {
  if (commands.length === 0) return ok(design);
  const { design: before, hidden: hiddenBefore } = withHiddenApart(design);
  let hidden = hiddenBefore;
  let now = before;
  let cropChange: CropChange | null = null;
  /** The design with the strands that the colors name. */
  let named = before;
  for (const command of commands) {
    const namesStrands = NAMES_STRANDS.has(command.kind);
    if (namesStrands) now = moveColors(named, now);
    const result = change(now, command, newId);
    if (!result.ok) return result;
    now = result.value;
    cropChange = result.cropChange ?? cropChange;
    // This one puts other colors in the place of those that were apart.
    if (command.kind === 'setColors') ({ design: now, hidden } = withHiddenApart(now));
    if (namesStrands) named = now;
  }
  const after = moveColors(named, now);
  const { colors } = hasSameStrips(before, after) ? design : settleColors(after, hidden);
  const settled = { ...after, colors: sameData(colors, design.colors) ? design.colors : colors };
  return { ...ok(isSame(settled, design) ? design : settled), cropChange };
}

/**
 * These have colors for the strands that are there when it is their turn. Any other command can change strands, and colors
 * then move at the end, because what an inferred tile has in between doesn't matter.
 */
const NAMES_STRANDS: ReadonlySet<Command['kind']> = new Set(['setColors', 'copyGroup']);

/** A new part of `Design` belongs in here too. Otherwise a command that changes only that part does nothing. */
const isSame = (a: Design, b: Design): boolean =>
  a.palette === b.palette &&
  a.groups === b.groups &&
  a.links === b.links &&
  a.colors === b.colors &&
  a.settings === b.settings;

/** Whether nothing has changed besides the order of the groups and their places. */
function hasSameStrips(a: Design, b: Design): boolean {
  if (a.palette !== b.palette || a.links !== b.links || a.colors !== b.colors) return false;
  if (a.groups === b.groups) return true;
  if (a.groups.length !== b.groups.length) return false;
  const before = new Map(a.groups.map((group) => [group.id, group]));
  return b.groups.every((group) => {
    const old = before.get(group.id);
    return old === group || sameData({ ...old, toCanvas: null }, { ...group, toCanvas: null });
  });
}

/** `newId` must return a different string each time. */
export const execute = (design: Design, command: Command, newId: () => string): Outcome =>
  executeAll(design, [command], newId);

function change(design: Design, command: Command, newId: () => string): Outcome {
  switch (command.kind) {
    case 'addTileDef':
      return ok(addTileDef(design, command.def, newId));
    case 'duplicateTileDef':
      return duplicateTileDef(design, command.def, newId);
    case 'deleteTileDef':
      return deleteTileDef(design, command.def);
    case 'setMotifs':
      return setMotifs(design, command.motifs);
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
    case 'linkEdges':
      return linkEdges(design, command.link);
    case 'breakEdge':
      return breakEdge(design, command.edge, newId);
    case 'breakSeam':
      return breakSeam(design, command.edges, newId);
    case 'joinTouching':
      return ok(joinTouching(design));
    case 'setCrop':
      return setCrop(design, command.group, command.crop);
    case 'setColors':
      return setColors(design, command.colors, newId);
    case 'setSettings':
      return ok(setSettings(design, command.settings));
    default:
      return assertNever(command);
  }
}
