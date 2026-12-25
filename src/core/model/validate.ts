import { assertNever } from '../brand.ts';
import { isPart } from './colors.ts';
import type { Design, EdgeRef, Group, Join } from './design.ts';
import { edgeKey } from './designIndex.ts';
import { exactGroupProblems } from './exactGroupProblems.ts';
import { isKnown, isPolygon } from './exactShape.ts';
import type { TileShape } from './tile.ts';

/** Problems that the types can't rule out. An empty list means the design is sound. */
export function validateDesign(design: Design): readonly string[] {
  const problems: string[] = [];
  const unique = (what: string, ids: readonly string[]) => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) problems.push(`${what} id ${id} is used twice`);
      seen.add(id);
    }
    return seen;
  };

  const defs = new Map(design.palette.map((def) => [def.id, def]));
  for (const { id, shape } of design.palette) {
    if (isKnown(shape) && !isPolygon(shape)) problems.push(`Tile definition ${id} has an impossible shape`);
  }
  unique(
    'Tile definition',
    design.palette.map((def) => def.id),
  );
  unique(
    'Group',
    design.groups.map((group) => group.id),
  );
  unique(
    'Color',
    design.colors.map((color) => color.id),
  );
  const hexes = design.colors.map(({ color }) => color);
  for (const hex of new Set(hexes.filter((color, i) => hexes.indexOf(color) < i))) {
    problems.push(`There are several groups with the color ${hex}`);
  }
  unique(
    'Tile',
    design.groups.flatMap((group) => group.tiles.map((tile) => tile.id)),
  );

  const sides = new Map<string, number>();
  const groupOf = new Map<string, string>();
  for (const group of design.groups) {
    if (group.tiles.length === 0) problems.push(`Group ${group.id} has no tiles`);
    for (const tile of group.tiles) {
      const def = defs.get(tile.def);
      if (!def) problems.push(`Tile ${tile.id} uses missing definition ${tile.def}`);
      else sides.set(tile.id, countSides(def.shape));
      groupOf.set(tile.id, group.id);
      for (const strand of tile.ownStrands ?? []) {
        for (const end of [strand.start, strand.end]) {
          if (end.edge < 0 || end.edge >= (sides.get(tile.id) ?? 0)) {
            problems.push(`A strand of tile ${tile.id} ends on missing edge ${end.edge}`);
          }
        }
      }
    }
  }

  const checkEdge = (where: string, edge: EdgeRef) => {
    const count = sides.get(edge.tile);
    if (count === undefined) problems.push(`${where} refers to missing tile ${edge.tile}`);
    else if (!Number.isInteger(edge.edge) || edge.edge < 0 || edge.edge >= count) {
      problems.push(`${where} refers to missing edge ${edge.edge} of tile ${edge.tile}`);
    }
  };

  const planarJoins = (group: Group): readonly Join[] => {
    if (group.kind === 'measured') return group.planarJoins;
    const placed = exactGroupProblems(group, defs);
    problems.push(...placed.problems);
    return placed.joins;
  };
  for (const group of design.groups) {
    const joins = [...planarJoins(group), ...group.nonPlanarJoins];
    const joined = new Set<string>();
    for (const { a, b } of joins) {
      for (const edge of [a, b]) {
        checkEdge(`A join in group ${group.id}`, edge);
        if (sides.has(edge.tile) && groupOf.get(edge.tile) !== group.id) {
          problems.push(`A join in group ${group.id} refers to tile ${edge.tile} of another group`);
        }
        const key = edgeKey(edge);
        if (joined.has(key)) problems.push(`Edge ${key} is joined twice`);
        joined.add(key);
      }
    }
  }

  for (const point of design.crop.points) {
    if (point.kind === 'edgeMidpoint') {
      checkEdge('A crop point', point.edge);
      continue;
    }
    const count = sides.get(point.tile);
    if (count === undefined) problems.push(`A crop point refers to missing tile ${point.tile}`);
    else if (point.kind === 'vertex' && !(point.vertex >= 0 && point.vertex < count)) {
      problems.push(`A crop point refers to missing vertex ${point.vertex} of tile ${point.tile}`);
    }
  }

  for (const color of design.colors) {
    for (const ref of color.strips.flat()) {
      if (!groupOf.has(ref.tile)) problems.push(`Color ${color.name} refers to missing tile ${ref.tile}`);
      else if (!Number.isInteger(ref.strand) || ref.strand < 0) {
        problems.push(`Color ${color.name} refers to impossible strand ${ref.strand}`);
      } else if (ref.part && !isPart(ref.part)) {
        problems.push(`Color ${color.name} refers to impossible part ${ref.part.join(' to ')} of a strand`);
      }
    }
  }
  return problems;
}

/** Without looking for the vertices, because an impossible shape has none. */
function countSides(shape: TileShape): number {
  switch (shape.kind) {
    case 'regular':
      return shape.sides;
    case 'exact':
      return shape.lengths.length;
    case 'measured':
      return shape.vertices.length;
    default:
      return assertNever(shape);
  }
}
