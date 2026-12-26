import { memo } from 'react';
import { freeEdges } from '../../core/commands/edges.ts';
import { cropOf } from '../../core/crop/crop.ts';
import type { Point } from '../../core/geometry/space.ts';
import type { Line } from '../../core/geometry/vector.ts';
import type { Group } from '../../core/model/design.ts';
import type { DesignIndex } from '../../core/model/designIndex.ts';
import { type SharedStrands, strandsIn } from '../../core/pattern/strandsIn.ts';
import { dotsPath, matrix, polygonPath, segmentsPath, strandsPath } from '../drawing/paths.ts';
import { useEditor } from '../store/editorStore.ts';
import { CropInHand, NotInHand } from './crop/CropInHand.tsx';
import { groupLayers, type Layer, layerPathIds, outlineInGroup } from './groupLayers.ts';
import { LayerMarks } from './LayerMarks.tsx';

interface GroupDrawingProps {
  readonly group: Group;
  /** Of the design that the group is in. */
  readonly index: DesignIndex;
}

/** Moving a group or its crop only changes a matrix or a path here. Its content isn't drawn again. */
export function GroupDrawing({ group, index }: GroupDrawingProps) {
  const inTool = useEditor(({ mode }) => (mode.kind === 'crop' ? mode.group : null));
  const isInHand = inTool === group.id;
  // In the tool, what is cut off can still be seen.
  const crop = isInHand ? null : cropOf(group);
  return (
    <g data-group={group.id} transform={matrix(group.toCanvas)}>
      {crop && (
        <clipPath id={cropId(group)}>
          <path d={polygonPath(crop)} />
        </clipPath>
      )}
      <GroupContent group={group} index={index} isCropped={crop !== null} />
      {crop && (
        <path
          d={polygonPath(crop)}
          data-crop-line
          className="stroke-[calc(var(--screen-px)*1.5)] stroke-ink [stroke-dasharray:calc(var(--screen-px)*6)_calc(var(--screen-px)*5)]"
        />
      )}
      {isInHand && <CropInHand group={group} index={index} />}
      {inTool && !isInHand && <NotInHand group={group} index={index} />}
    </g>
  );
}

const cropId = ({ id }: Group): string => `crop-${id}`;

interface GroupContentProps extends GroupDrawingProps {
  readonly isCropped: boolean;
}

const GroupContent = memo(function GroupContent({ group, index, isCropped }: GroupContentProps) {
  return groupLayers(index, group).map((layer) => (
    <LayerDrawing key={layer.number} layer={layer} group={group} index={index} isCropped={isCropped} />
  ));
}, looksTheSame);

/**
 * All outlines are one path, and all edges are three, because one long path is drawn much faster than many short ones.
 * Strands come before them, because the drawing is about tiles.
 *
 * Colors are on the elements around the paths, so that highlights can use the same paths in other colors.
 *
 * Outside a crop, only the edges are left. The tiles still hide what lies under them, as they do for the pointer.
 */
function LayerDrawing({ layer, group, index, isCropped }: GroupContentProps & { readonly layer: Layer }) {
  const { tiles, joins, linked } = layer;
  const free = freeEdges(index, tiles).map(({ line }) => line);
  const ids = layerPathIds(group.id, layer.number);
  const strands = strandsIn(index);
  const clip = isCropped ? { clipPath: `url(#${cropId(group)})` } : undefined;
  return (
    <>
      {isCropped && <use href={`#${ids.tiles}`} className="fill-canvas" />}
      <g className="fill-tile" {...clip}>
        <path id={ids.tiles} d={tiles.map(outlineInGroup).join('')} />
      </g>
      <g className="stroke-(length:--strand-width) stroke-strand" {...clip}>
        {tiles.map(({ id, toGroup }) => (
          <use key={id} href={`#${strandsId(strands.of(id))}`} transform={matrix(toGroup)} />
        ))}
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
      <LayerMarks group={group.id} layer={layer.number} />
    </>
  );
}

/**
 * A new index comes with every change, but most changes leave the tiles and joins of a group as they are: moving it or its crop,
 * giving its tiles another motif, and all that happens to other groups. The shape of a definition never changes. An inferred tile can
 * have other neighbors in another group that it is linked to.
 */
function looksTheSame(
  { group: a, index: before, isCropped: wasCropped }: GroupContentProps,
  { group: b, index: after, isCropped }: GroupContentProps,
): boolean {
  const joinsOf = (group: Group) => (group.kind === 'measured' ? group.joins : null);
  const [links, others] = [before.links(a.id), after.links(b.id)];
  const [strands, now] = [strandsIn(before), strandsIn(after)];
  return (
    a.id === b.id &&
    wasCropped === isCropped &&
    a.tiles === b.tiles &&
    joinsOf(a) === joinsOf(b) &&
    links.length === others.length &&
    links.every((link, i) => link === others[i]) &&
    a.tiles.every(({ id }) => strands.of(id).id === now.of(id).id)
  );
}

/**
 * The strands of each tile definition, and of each kind of surroundings that inferred tiles have, once. The tiles on the canvas
 * refer to them, so a new motif only changes these few paths.
 */
export const StrandDefinitions = ({ index }: Pick<GroupDrawingProps, 'index'>) => (
  <defs>
    {strandsIn(index).all.map((shared) => (
      <path key={shared.id} id={strandsId(shared)} d={strandsPath(shared.strands)} />
    ))}
  </defs>
);

const strandsId = ({ id }: SharedStrands): string => `strands-${id}`;

/** Each end once. Only these corners have a handle. The others get one under the pointer, to keep the pattern clear. */
function endsOf(edges: readonly Line<'group'>[]): readonly Point<'group'>[] {
  // Tiles side by side have the same corner, but for rounding.
  const known = new Map(
    edges.flat().map((corner) => [`${corner.x.toFixed(1)} ${corner.y.toFixed(1)}`, corner]),
  );
  return [...known.values()];
}
