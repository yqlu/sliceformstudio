import { assertNever, type GroupId, type TileDefId, type TileId } from '../brand.ts';
import { isPart } from './colors.ts';
import type { ColorGroup, CropPoint, Design, EdgeRef, Group, Join } from './design.ts';
import { edgeKey } from './designIndex.ts';
import { exactGroupProblems } from './exactGroupProblems.ts';
import { isKnown, isPolygon } from './exactShape.ts';
import type { TileDef, TileShape } from './tile.ts';

type Problems = readonly string[];
type Defs = ReadonlyMap<TileDefId, TileDef>;
/** All tiles on the canvas. `sides` is null if there is no such definition, which is a problem of its own. */
type Tiles = ReadonlyMap<TileId, { readonly group: GroupId; readonly sides: number | null }>;

/** Problems that the types can't rule out. An empty list means the design is sound. */
export function validateDesign({ palette, groups, links, crop, colors }: Design): Problems {
  const defs: Defs = new Map(palette.map((def) => [def.id, def]));
  const tiles: Tiles = new Map(
    groups.flatMap((group) =>
      group.tiles.map(({ id, def }) => {
        const shape = defs.get(def)?.shape;
        return [id, { group: group.id, sides: shape ? countSides(shape) : null }] as const;
      }),
    ),
  );
  const checked = groups.map((group) => ({ group, ...positionsAndJoins(group, defs) }));
  return [
    ...usedTwice('Tile definition', palette.map(idOf)),
    ...usedTwice('Group', groups.map(idOf)),
    ...usedTwice(
      'Tile',
      groups.flatMap((group) => group.tiles.map(idOf)),
    ),
    ...usedTwice('Color', colors.map(idOf)),
    ...palette.flatMap(shapeProblems),
    ...checked.flatMap(({ group, problems, joins }) => [
      ...tileProblems(group, defs, tiles),
      ...problems,
      ...joinProblems(group, joins, tiles),
    ]),
    ...endsOf(links).flatMap((edge) => edgeProblems('A link', edge, tiles)),
    // An edge has one partner at most, by a join or by a link.
    ...repeated(endsOf([...checked.flatMap(({ joins }) => joins), ...links]).map(edgeKey)).map(
      (edge) => `Edge ${edge} is joined twice`,
    ),
    ...crop.points.flatMap((point) => cropPointProblems(point, tiles)),
    ...repeated(colors.map(({ color }) => color)).map(
      (hex) => `There are several groups with the color ${hex}`,
    ),
    ...colors.flatMap((color) => colorProblems(color, tiles)),
  ];
}

/** What is in a list more than once. */
function repeated<T>(items: readonly T[]): readonly T[] {
  const seen = new Set<T>();
  const again = new Set<T>();
  for (const item of items) (seen.has(item) ? again : seen).add(item);
  return [...again];
}

const usedTwice = (what: string, ids: readonly string[]): Problems =>
  repeated(ids).map((id) => `${what} id ${id} is used twice`);

const idOf = ({ id }: { readonly id: string }): string => id;

const shapeProblems = ({ id, shape }: TileDef): Problems =>
  isKnown(shape) && !isPolygon(shape) ? [`Tile definition ${id} has an impossible shape`] : [];

function tileProblems({ id: group, tiles }: Group, defs: Defs, all: Tiles): Problems {
  if (tiles.length === 0) return [`Group ${group} has no tiles`];
  return tiles.flatMap(({ id, def, ownStrands = [] }) => {
    if (!defs.has(def)) return [`Tile ${id} uses missing definition ${def}`];
    return ownStrands.flatMap(({ start, end }) =>
      [start, end].flatMap(({ edge }) => edgeProblems(`A strand of tile ${id}`, { tile: id, edge }, all)),
    );
  });
}

function edgeProblems(where: string, { tile, edge }: EdgeRef, tiles: Tiles): Problems {
  const found = tiles.get(tile);
  if (!found) return [`${where} refers to missing tile ${tile}`];
  if (found.sides === null || isIndex(edge, found.sides)) return [];
  return [`${where} refers to missing edge ${edge} of tile ${tile}`];
}

const isIndex = (index: number, count: number): boolean =>
  Number.isInteger(index) && index >= 0 && index < count;

const positionsAndJoins = (group: Group, defs: Defs) =>
  group.kind === 'exact' ? exactGroupProblems(group, defs) : { problems: [], joins: group.joins };

const endsOf = (joins: readonly Join[]): readonly EdgeRef[] => joins.flatMap(({ a, b }) => [a, b]);

function joinProblems({ id }: Group, joins: readonly Join[], tiles: Tiles): Problems {
  const where = `A join in group ${id}`;
  return endsOf(joins).flatMap((edge) => [
    ...edgeProblems(where, edge, tiles),
    ...((tiles.get(edge.tile)?.group ?? id) === id
      ? []
      : [`${where} refers to tile ${edge.tile} of another group`]),
  ]);
}

function cropPointProblems(point: CropPoint, tiles: Tiles): Problems {
  const where = 'A crop point';
  if (point.kind === 'edgeMidpoint') return edgeProblems(where, point.edge, tiles);
  const found = tiles.get(point.tile);
  if (!found) return [`${where} refers to missing tile ${point.tile}`];
  if (point.kind === 'center' || found.sides === null || isIndex(point.vertex, found.sides)) return [];
  return [`${where} refers to missing vertex ${point.vertex} of tile ${point.tile}`];
}

const colorProblems = ({ color, strips }: ColorGroup, tiles: Tiles): Problems =>
  strips.flat().flatMap(({ tile, strand, part }) => {
    const where = `Color ${color}`;
    if (!tiles.has(tile)) return [`${where} refers to missing tile ${tile}`];
    if (!isIndex(strand, Number.POSITIVE_INFINITY)) return [`${where} refers to impossible strand ${strand}`];
    if (part && !isPart(part)) {
      return [`${where} refers to impossible part ${part.join(' to ')} of a strand`];
    }
    return [];
  });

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
