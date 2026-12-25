import { memo } from 'react';
import { freeEdges } from '../../core/commands/edges.ts';
import { apply } from '../../core/geometry/space.ts';
import type { Line } from '../../core/geometry/vector.ts';
import type { Group } from '../../core/model/design.ts';
import { type DesignIndex, edgeInGroup, type PlacedTile } from '../../core/model/designIndex.ts';
import { shapeVertices } from '../../core/model/shape.ts';
import type { TileDef } from '../../core/model/tile.ts';
import { placeStrands } from '../../core/pattern/place.ts';
import { matrix, motifPath, polygonPath, segmentsPath, strandsPath } from '../drawing/paths.ts';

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

/**
 * All outlines are one path, and all edges are three, because one long path is drawn much faster than many short ones.
 * Strands come last, so that nothing is in front of them.
 *
 * Colors are on the elements around the paths, so that highlights can use the same paths in other colors.
 */
const GroupContent = memo(function GroupContent({ group, index }: GroupDrawingProps) {
  const tiles = index.tiles(group.id);
  const ids = groupPathIds(group);
  return (
    <>
      <g className="fill-tile">
        <path id={ids.tiles} d={tiles.map(outlineInGroup).join('')} />
      </g>
      <g className="stroke-(length:--edge-width) stroke-edge-free">
        <path id={ids.freeEdges} d={segmentsPath(freeEdges(index, tiles).map(({ line }) => line))} />
      </g>
      <g className="stroke-(length:--edge-width) stroke-edge-joined">
        <path d={segmentsPath(edgesOnEachOther(index, group))} />
        <path
          d={segmentsPath(linkedEdges(index, group))}
          className="[stroke-dasharray:calc(var(--edge-width)*5)_calc(var(--edge-width)*4)]"
        />
      </g>
      <g className="stroke-(length:--strand-width) stroke-strand">
        {tiles.map((tile) => (
          <TileStrands key={tile.id} placed={tile} />
        ))}
      </g>
    </>
  );
}, looksTheSame);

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
export const groupPathIds = ({ id }: Pick<Group, 'id'>) => ({
  tiles: `tiles-${id}`,
  freeEdges: `free-edges-${id}`,
});

export const outlineInGroup = ({ def, toGroup }: PlacedTile): string =>
  polygonPath(shapeVertices(def.shape).map((corner) => apply(toGroup, corner)));

/** One line for both. */
const edgesOnEachOther = (index: DesignIndex, group: Group): readonly Line<'group'>[] =>
  index.joins(group.id).flatMap(({ a, planar }) => (planar ? [edgeInGroup(index, a)] : []));

/** Joined where they are. Dashes tell that the partner is somewhere else. */
const linkedEdges = (index: DesignIndex, group: Group): readonly Line<'group'>[] =>
  group.nonPlanarJoins.flatMap(({ a, b }) => [edgeInGroup(index, a), edgeInGroup(index, b)]);
