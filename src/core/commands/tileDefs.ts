import { err, ok, type Result, type TileDefId, tileDefId } from '../brand.ts';
import type { Design } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import type { TileDef } from '../model/tile.ts';
import type { CommandError } from './command.ts';

/** New definitions go to the end of the palette. */
export function addTileDef(design: Design, def: TileDef, newId: () => string): Design {
  const taken = indexDesign(design).hasDef(def.id);
  return { ...design, palette: [...design.palette, taken ? { ...def, id: tileDefId(newId()) } : def] };
}

export function duplicateTileDef(
  design: Design,
  id: TileDefId,
  newId: () => string,
): Result<Design, CommandError> {
  const index = indexDesign(design);
  if (!index.hasDef(id)) return err({ kind: 'notFound' });
  const copy = { ...index.def(id), id: tileDefId(newId()) };
  return ok({ ...design, palette: [...design.palette, copy] });
}

export function deleteTileDef(design: Design, id: TileDefId): Result<Design, CommandError> {
  if (!indexDesign(design).hasDef(id)) return err({ kind: 'notFound' });
  const inUse = design.groups.some((group) => group.tiles.some((tile) => tile.def === id));
  if (inUse) return err({ kind: 'tileDefInUse' });
  return ok({ ...design, palette: design.palette.filter((def) => def.id !== id) });
}
