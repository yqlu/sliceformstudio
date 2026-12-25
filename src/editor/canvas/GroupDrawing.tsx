import { memo } from 'react';
import { freeEdges } from '../../core/commands/edges.ts';
import { apply, type Point } from '../../core/geometry/space.ts';
import type { Line } from '../../core/geometry/vector.ts';
import type { EdgeRef, Group } from '../../core/model/design.ts';
import { type DesignIndex, edgeInGroup, type PlacedTile } from '../../core/model/designIndex.ts';
import { shapeVertices } from '../../core/model/shape.ts';
import type { TileDef } from '../../core/model/tile.ts';
import { placeStrands } from '../../core/pattern/place.ts';
import { layersOf } from '../drawing/layers.ts';
import { dotsPath, matrix, motifPath, polygonPath, segmentsPath, strandsPath } from '../drawing/paths.ts';

interface GroupDrawingProps {
  readonly group: Group;
  /** Of the design that the group is in. */
  readonly index: DesignIndex;
}

/** Moving a group only changes the matrix here. Its content isn't drawn again. */
export const GroupDrawing = ({ group, index }: GroupDrawingProps) => (
  <g data-group={group.id} transform={matrix(group.toCanvas)}>
    <GroupContent group={group} index={index} />
  </g>
);

const GroupContent = memo(function GroupContent({ group, index }: GroupDrawingProps) {
  return groupLayers(index, group).map((layer) => (
    <LayerDrawing key={layer.number} layer={layer} group={group} index={index} />
  ));
}, looksTheSame);

/**
 * All outlines are one path, and all edges are three, because one long path is drawn much faster than many short ones.
 * Strands come last, so that nothing is in front of them.
 *
 * Colors are on the elements around the paths, so that highlights can use the same paths in other colors.
 */
function LayerDrawing({ layer, group, index }: GroupDrawingProps & { readonly layer: Layer }) {
  const { tiles, joins, linked } = layer;
  const free = freeEdges(index, tiles).map(({ line }) => line);
  const ids = layerPathIds(group, layer);
  return (
    <>
      <g className="fill-tile">
        <path id={ids.tiles} d={tiles.map(outlineInGroup).join('')} />
      </g>
      <g className="stroke-(length:--edge-width) stroke-edge-free">
        <path id={ids.freeEdges} d={segmentsPath(free)} />
      </g>
      <g className="stroke-(length:--edge-width) stroke-edge-joined">
        <path d={segmentsPath(joins)} />
        <path
          d={segmentsPath(linked)}
          className="[stroke-dasharray:calc(var(--edge-width)*5)_calc(var(--edge-width)*4)]"
        />
      </g>
      <g className="stroke-(length:--handle-width) stroke-edge-free [stroke-linecap:round]">
        <path id={ids.handles} d={dotsPath(endsOf(free))} />
      </g>
      <g className="stroke-(length:--strand-width) stroke-strand">
        {tiles.map((tile) => (
          <TileStrands key={tile.id} placed={tile} />
        ))}
      </g>
    </>
  );
}

/** What is drawn at once. Only tiles that overlap others are in a layer of their own, in front of those. */
interface Layer {
  /** From 0 at the back. */
  readonly number: number;
  readonly tiles: readonly PlacedTile[];
  /** Edges that lie on each other, one line for both. */
  readonly joins: readonly Line<'group'>[];
  /** Edges that were joined where they are. Dashes tell that the partner is somewhere else. */
  readonly linked: readonly Line<'group'>[];
}

function groupLayers(index: DesignIndex, group: Group): readonly Layer[] {
  const tiles = index.tiles(group.id);
  const numbers = layerNumbers(index, group);
  const layerOf = ({ tile }: EdgeRef) => numbers[index.tile(tile).position] ?? 0;
  const joins = index
    .joins(group.id)
    .map(({ a, b, planar }) => ({ a, b, planar, layer: Math.max(layerOf(a), layerOf(b)) }));
  return Array.from({ length: Math.max(0, ...numbers) + 1 }, (_, number) => ({
    number,
    tiles: tiles.filter((_, i) => numbers[i] === number),
    joins: joins.flatMap(({ a, planar, layer }) =>
      planar && layer === number ? [edgeInGroup(index, a)] : [],
    ),
    linked: joins
      .flatMap(({ a, b, planar }) => (planar ? [] : [a, b]))
      .filter((edge) => layerOf(edge) === number)
      .map((edge) => edgeInGroup(index, edge)),
  }));
}

/** Shapes never change, so where the tiles of a list are never does either. */
const knownLayers = new WeakMap<Group['tiles'], readonly number[]>();

/** The layer of each tile of a group. */
function layerNumbers(index: DesignIndex, { id, tiles }: Group): readonly number[] {
  const numbers = knownLayers.get(tiles) ?? layersOf(index.tiles(id).map(cornersInGroup));
  knownLayers.set(tiles, numbers);
  return numbers;
}

/**
 * A new index comes with every change, but most changes leave the tiles and joins of a group as they are: moving it, giving
 * its tiles another motif, and all that happens to other groups. The shape of a definition never changes.
 */
function looksTheSame({ group: a }: GroupDrawingProps, { group: b }: GroupDrawingProps): boolean {
  const planarJoins = (group: Group) => (group.kind === 'measured' ? group.planarJoins : null);
  return (
    a.id === b.id &&
    a.tiles === b.tiles &&
    a.nonPlanarJoins === b.nonPlanarJoins &&
    planarJoins(a) === planarJoins(b)
  );
}

function TileStrands({ placed: { tile, def, toGroup } }: { readonly placed: PlacedTile }) {
  const transform = matrix(toGroup);
  if (!tile.ownStrands) return <use href={`#${strandsId(def)}`} transform={transform} />;
  return <path d={strandsPath(placeStrands(def.shape, tile.ownStrands))} transform={transform} />;
}

/** The strands of each tile definition, once. The tiles on the canvas refer to them. */
export const StrandDefinitions = memo(function StrandDefinitions({
  palette,
}: {
  readonly palette: readonly TileDef[];
}) {
  return (
    <defs>
      {palette.map((def) => (
        <path key={def.id} id={strandsId(def)} d={motifPath(def)} />
      ))}
    </defs>
  );
});

const strandsId = ({ id }: TileDef): string => `strands-${id}`;

/** For <use>, in the group's own coordinates. */
const layerPathIds = ({ id }: Pick<Group, 'id'>, { number }: Pick<Layer, 'number'>) => ({
  tiles: `tiles-${id}-${number}`,
  freeEdges: `free-edges-${id}-${number}`,
  handles: `handles-${id}-${number}`,
});
export const groupPathIds = (index: DesignIndex, group: Group) =>
  [...new Set(layerNumbers(index, group))].map((number) => layerPathIds(group, { number }));

export const cornersInGroup = ({ def, toGroup }: PlacedTile): readonly Point<'group'>[] =>
  shapeVertices(def.shape).map((corner) => apply(toGroup, corner));
export const outlineInGroup = (tile: PlacedTile): string => polygonPath(cornersInGroup(tile));

/**
 * Each end once. These corners always have a handle. The others only get one while the pointer is on their tile, to keep the
 * pattern clear.
 */
function endsOf(edges: readonly Line<'group'>[]): readonly Point<'group'>[] {
  // Tiles side by side have the same corner, but for rounding.
  const known = new Map(
    edges.flat().map((corner) => [`${corner.x.toFixed(1)} ${corner.y.toFixed(1)}`, corner]),
  );
  return [...known.values()];
}
