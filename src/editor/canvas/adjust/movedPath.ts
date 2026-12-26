import type { DrawnDef } from '../../../core/model/tile.ts';
import type { FreeVariable } from '../../../core/optimize/constraint.ts';
import { endsOf } from '../../../core/optimize/lines.ts';
import { linesMovedBy } from '../../../core/optimize/moves.ts';
import { segmentsPath } from '../../drawing/paths.ts';

let last: { readonly def: DrawnDef; readonly key: string; readonly path: string } | null = null;

/** The lines of a tile that move with some points. The pointer stays on the same ones for a while. */
export function movedPath(def: DrawnDef, points: readonly FreeVariable[]): string {
  const key = JSON.stringify(points);
  if (last?.def !== def || last.key !== key) {
    const path = segmentsPath(linesMovedBy(def, points).map((line) => endsOf(def, line)));
    last = { def, key, path };
  }
  return last.path;
}
