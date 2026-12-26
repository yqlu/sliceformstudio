import { samePlace } from '../geometry/vector.ts';
import type { DrawnDef } from '../model/tile.ts';
import type { FreeVariable } from './constraint.ts';
import { endsOf, linesOf, type StrandPart } from './lines.ts';
import { readVariable, writeVariable } from './variables.ts';

/** px or degrees. Enough to tell what moves from what doesn't, and too little to rearrange anything. */
const NUDGE = 0.01;

/** All lines of a tile that move when some of its points do. */
export function linesMovedBy(def: DrawnDef, points: readonly FreeVariable[]): readonly StrandPart[] {
  const moved = points.reduce((before, point) => {
    const values = point.def === def.id ? readVariable(before, point) : null;
    return values
      ? writeVariable(
          before,
          point,
          values.map((value) => value + NUDGE),
        )
      : before;
  }, def);
  if (moved === def) return [];
  const [was, is] = [linesOf(def), linesOf(moved)];
  // With as many lines as before, each one is still in its place.
  if (was.length !== is.length) return was;
  return was.filter((line, i) => {
    const [other] = is.slice(i, i + 1);
    const [[from, to], [nowFrom, nowTo]] = [endsOf(def, line), endsOf(moved, other ?? line)];
    return !samePlace(from, nowFrom, NUDGE / 20) || !samePlace(to, nowTo, NUDGE / 20);
  });
}
