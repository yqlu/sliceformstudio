import { err, type GroupId, type TileDefId } from '../brand.ts';
import type { Design, ExactGroup } from '../model/design.ts';
import { withExactTiles } from './apply.ts';
import { type MeasuredReason, rebuildGroup } from './group.ts';
import { cropsTheSame, tilesWithOtherStrips } from './strips.ts';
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
  let options = readTiles(design.palette);
  let mayStretch = true;
  for (;;) {
    const { readings, isStretched, ...recognized } = recognizeWith(design, options, mayStretch);
    const changed = tilesWithOtherStrips(design, recognized.design, readings);
    if (changed.size > 0) {
      options = new Map([...options].map(([def, read]) => [def, changed.has(def) ? err('motif') : read]));
      continue;
    }
    // A crop line can be on the other side of a crossing or a corner when its ends have moved so far.
    if (!isStretched || cropsTheSame(design, recognized.design, readings)) return recognized;
    mayStretch = false;
  }
}

interface AcceptedDesign extends RecognizedDesign {
  /** Of the tiles that have an exact shape now. */
  readonly readings: ReadonlyMap<TileDefId, TileReading>;
  readonly isStretched: boolean;
}

function recognizeWith(
  design: Design,
  options: ReturnType<typeof readTiles>,
  mayStretch: boolean,
): AcceptedDesign {
  const certain = new Map<TileDefId, TileReading>();
  const doubtful = new Set<TileDefId>();
  const exact = new Map<GroupId, ExactGroup>();
  const measured = new Map<GroupId, MeasuredReason>();
  let isStretched = false;
  const groups = design.groups.flatMap((group) => (group.kind === 'measured' ? [group] : []));
  // A single rectangle can have any length. So groups in which only one fits come first, wherever they are in the list.
  for (const isFirstRound of [true, false]) {
    for (const group of groups) {
      if (exact.has(group.id) || measured.has(group.id)) continue;
      const { result, readings, ...rebuilt } = rebuildGroup(group, options, certain, mayStretch);
      if (isFirstRound && rebuilt.hasOtherChoice) continue;
      if (result.ok) {
        exact.set(group.id, result.value);
        isStretched ||= rebuilt.isStretched;
        for (const [def, reading] of readings) certain.set(def, reading);
      } else {
        measured.set(group.id, result.error);
        if (!speaksAgainstShapes(result.error)) continue;
        for (const [def, { moved }] of readings) if (moved > SAME_SHAPE) doubtful.add(def);
      }
    }
  }
  const accepted = new Map<TileDefId, TileReading>();
  for (const [def, read] of options) {
    const reading = certain.get(def) ?? (read.ok && !doubtful.has(def) ? read.value[0] : null);
    if (reading?.successors) accepted.set(def, reading);
  }
  return { design: withExactTiles(design, accepted, exact), measured, readings: accepted, isStretched };
}

/** px. Vertices that move less than this only lose rounding errors. */
const SAME_SHAPE = 1e-5;

/** Tiles that don't fit together may not have the shapes that they seem to have. */
const speaksAgainstShapes = ({ kind }: MeasuredReason): boolean => kind === 'gaps' || kind === 'moved';
