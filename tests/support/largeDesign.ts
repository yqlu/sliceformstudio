import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defined, edgeIndex, type GroupId } from '../../src/core/brand.ts';
import type { Command } from '../../src/core/commands/command.ts';
import { execute } from '../../src/core/commands/execute.ts';
import { openDesign } from '../../src/core/file/openDesign.ts';
import { placeLine } from '../../src/core/geometry/segment.ts';
import { apply, compose, invert, type Point, rotation, translation } from '../../src/core/geometry/space.ts';
import { cross, direction, type Line, midpoint, subtract } from '../../src/core/geometry/vector.ts';
import type { Design, EdgeRef } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeEdges, shapeVertices } from '../../src/core/model/shape.ts';

const GALLERY = fileURLToPath(new URL('../../static/slfm_files/gallery/', import.meta.url));

export const galleryText = (name: string): string => readFileSync(`${GALLERY}${name}.slfm`, 'utf8');

/**
 * Strata with 8 times as many tiles, all in one group: 1,160. Made like a user would do it, by copying the group and
 * joining the copy to it, three times.
 */
export function largeStrata(): Design {
  let next = 0;
  const newId = () => `large${next++}`;
  const opened = openDesign(galleryText('strata'), newId);
  if (!opened.ok) throw new Error(`Could not open Strata: ${opened.error.kind}`);
  let design = opened.value;
  const run = (command: Command) => {
    const result = execute(design, command, newId);
    if (!result.ok) throw new Error(`${command.kind} was refused: ${result.error.kind}`);
    design = result.value;
  };
  for (let doubled = 0; doubled < 3; doubled++) {
    const original = defined(design.groups[0], 'group').id;
    run({ kind: 'copyGroup', group: original });
    const copy = defined(design.groups.at(-1), 'copy').id;
    run({ kind: 'joinEdges', ...compactPair(design, original, copy), planar: true });
  }
  return design;
}

interface OuterEdge {
  readonly ref: EdgeRef;
  readonly line: Line<'group'>;
}

/**
 * Edges with a whole group on one side of them. If two groups are joined at such edges, their tiles can't overlap,
 * because each group stays on its own side.
 */
function outerEdges(design: Design, group: GroupId): readonly OuterEdge[] {
  const index = indexDesign(design);
  const tiles = index.tiles(group);
  const corners = cornersOf(design, group);
  return tiles.flatMap((tile) =>
    shapeEdges(tile.def.shape).flatMap((edge, i, { length }): readonly OuterEdge[] => {
      const line = placeLine(tile.toGroup, edge);
      const isOuter = corners.every((corner) => cross(direction(line), subtract(corner, line[0])) > -1);
      return isOuter ? [{ ref: { tile: tile.id, edge: edgeIndex(i, length) }, line }] : [];
    }),
  );
}

const cornersOf = (design: Design, group: GroupId): readonly Point<'group'>[] =>
  indexDesign(design)
    .tiles(group)
    .flatMap(({ def, toGroup }) => shapeVertices(def.shape).map((vertex) => apply(toGroup, vertex)));

/** The two outer edges that give the most compact result. */
function compactPair(design: Design, fixed: GroupId, moving: GroupId) {
  const [still, comes] = [cornersOf(design, fixed), cornersOf(design, moving)];
  let best: { readonly size: number; readonly fixed: EdgeRef; readonly moving: EdgeRef } | null = null;
  for (const a of outerEdges(design, fixed)) {
    for (const b of outerEdges(design, moving)) {
      const angle = ({ line }: OuterEdge) => Math.atan2(direction(line).y, direction(line).x);
      const turn = rotation<'group'>(angle(a) + Math.PI - angle(b));
      const [to, from] = [midpoint(a.line), midpoint(b.line)];
      const place = compose(
        translation<'group'>(to.x, to.y),
        compose(turn, invert(translation<'group'>(from.x, from.y))),
      );
      const all = [...still, ...comes.map((corner) => apply(place, corner))];
      const spread = (values: readonly number[]) =>
        values.reduce((max, value) => Math.max(max, value), -Infinity) -
        values.reduce((min, value) => Math.min(min, value), Infinity);
      const size = Math.hypot(spread(all.map(({ x }) => x)), spread(all.map(({ y }) => y)));
      if (!best || size < best.size) best = { size, fixed: a.ref, moving: b.ref };
    }
  }
  return defined(best, 'pair of outer edges');
}
