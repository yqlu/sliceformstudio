import type { GroupId, TileDefId } from '../brand.ts';
import type { Design, ExactGroup } from '../model/design.ts';
import { withExactTiles } from './apply.ts';
import { type MeasuredReason, rebuildGroup } from './group.ts';
import { readTiles, type TileReading } from './tile.ts';

export interface RecognizedDesign {
  readonly design: Design;
  /** Why some groups are measured. */
  readonly measured: ReadonlyMap<GroupId, MeasuredReason>;
}

/**
 * Gives tiles exact shapes and groups exact positions wherever that is possible without a visible change. Everything
 * stays where it is on the canvas, joined to the same tiles and with the same colors.
 */
export function recognizeDesign(design: Design): RecognizedDesign {
  const options = readTiles(design.palette);
  const certain = new Map<TileDefId, TileReading>();
  const doubtful = new Set<TileDefId>();
  const exact = new Map<GroupId, ExactGroup>();
  const measured = new Map<GroupId, MeasuredReason>();
  for (const group of design.groups) {
    if (group.kind === 'exact') continue;
    const { result, readings } = rebuildGroup(group, options, certain);
    if (result.ok) {
      exact.set(group.id, result.value);
      for (const [def, reading] of readings) certain.set(def, reading);
    } else {
      measured.set(group.id, result.error);
      if (!speaksAgainstShapes(result.error)) continue;
      for (const [def, { moved }] of readings) if (moved > SAME_SHAPE) doubtful.add(def);
    }
  }
  const accepted = new Map<TileDefId, TileReading>();
  for (const [def, read] of options) {
    const reading = certain.get(def) ?? (read.ok && !doubtful.has(def) ? read.value[0] : null);
    if (reading?.successors) accepted.set(def, reading);
  }
  return { design: withExactTiles(design, accepted, exact), measured };
}

/** px. Vertices that move less than this only lose rounding errors. */
const SAME_SHAPE = 1e-5;

/** Tiles that don't fit together may not have the shapes that they seem to have. */
const speaksAgainstShapes = ({ kind }: MeasuredReason): boolean => kind === 'gaps' || kind === 'moved';
