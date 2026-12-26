import type { TileId } from '../../src/core/brand.ts';
import type { Design } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { type DrawnDef, isDrawn, type TileDef } from '../../src/core/model/tile.ts';
import * as follow from '../../src/core/optimize/follow.ts';
import * as forces from '../../src/core/optimize/repulsion.ts';
import * as trial from '../../src/core/optimize/trial.ts';
import * as generate from '../../src/core/pattern/generate.ts';
import { type SharedStrands, strandsIn } from '../../src/core/pattern/strandsIn.ts';

/** Throws for an inferred tile, which has no strands by itself. */
export function drawn(def: TileDef): DrawnDef {
  if (!isDrawn(def)) throw new Error('An inferred tile has no strands by itself');
  return def;
}

// The functions of the core that need a definition with strands of its own, for tests that know theirs is one.

export const generateStrands = (def: TileDef) => generate.generateStrands(drawn(def));
export const strandStops = (def: TileDef) => trial.strandStops(drawn(def));
export const followStrands = (before: TileDef, after: TileDef) =>
  follow.followStrands(drawn(before), drawn(after));
export const repulsion = (def: TileDef) => forces.repulsion(drawn(def));
export const crowding = (def: TileDef) => forces.crowding(drawn(def));
export const leaving = (def: TileDef) => forces.leaving(drawn(def));

/** What a tile has where it is. */
export const strandsOn = (design: Design, tile: TileId): SharedStrands =>
  strandsIn(indexDesign(design)).of(tile);
