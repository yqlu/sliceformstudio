import { cva } from 'class-variance-authority';
import { memo, type ReactNode } from 'react';
import { assertNever, type GroupId, type TileDefId, type TileId } from '../../core/brand.ts';
import { joinsBrokenAt } from '../../core/commands/breakEdge.ts';
import { hasEdge } from '../../core/commands/edges.ts';
import { apply } from '../../core/geometry/space.ts';
import { type Line, midpoint } from '../../core/geometry/vector.ts';
import type { EdgeRef } from '../../core/model/design.ts';
import { type DesignIndex, edgeInGroup } from '../../core/model/designIndex.ts';
import { shapeVertices } from '../../core/model/shape.ts';
import { segmentsPath } from '../drawing/paths.ts';
import { selectionOf, shownDesign } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { NOTHING, type Selection } from '../store/mode.ts';
import { layerOfJoin, layerOfTile, layerPathIds, outlineInGroup } from './groupLayers.ts';
import { type Highlight, useHighlight } from './highlights.ts';
import { joinableEdges, type PickedEdge } from './joinable.ts';
import { useMotion } from './motion.ts';
import { sceneOf } from './scene.ts';

const SELECTED_AREA = 'fill-accent/16';
const line = cva('[stroke-linecap:round]', {
  variants: {
    look: {
      /** The group under the pointer. Not in blue, which is for what is selected or can be joined. */
      group: 'stroke-ink-muted stroke-[calc(var(--edge-width)+var(--screen-px))]',
      /** Much thicker than edges are otherwise, because a color alone is hard to see on a thin line. */
      hover: 'stroke-accent stroke-[calc(var(--edge-width)+var(--screen-px)*5)]',
      selected: 'stroke-accent stroke-[calc(var(--edge-width)+var(--screen-px)*2)]',
      /** The edge that waits for another one, and the one that it would be joined to right now. */
      picked: 'stroke-accent stroke-[calc(var(--edge-width)+var(--screen-px)*6)]',
      joinable: 'stroke-accent/75 stroke-[calc(var(--edge-width)+var(--screen-px)*4)]',
      break: 'stroke-edge-break stroke-[calc(var(--edge-width)+var(--screen-px)*5)]',
      /** From one of two joined edges to the other. */
      link: 'stroke-edge-break stroke-(length:--edge-width) [stroke-dasharray:calc(var(--screen-px)*4)]',
    },
  },
});

/** The handles of what is selected: rings, so that they stand out from a thick outline too. */
const Handles = ({ dots }: { readonly dots: ReactNode }) => (
  <g className="[stroke-linecap:round]">
    <g className="stroke-[calc(var(--handle-width)+var(--screen-px)*2)] stroke-accent">{dots}</g>
    <g className="stroke-[calc(var(--handle-width)-var(--screen-px))] stroke-canvas">{dots}</g>
  </g>
);

interface PlaceProps {
  readonly group: GroupId;
  readonly layer: number;
}

/**
 * What is selected or under the pointer in one layer of a group. It is part of that layer, so whatever covers its tiles
 * covers it too, and it moves along when the group does.
 */
export const LayerMarks = memo(function LayerMarks({ group, layer }: PlaceProps) {
  const { index } = useEditor((state) => sceneOf(shownDesign(state)));
  // With many groups, only those that something is marked in are drawn again.
  const selection = useEditor((state) => {
    const now = selectionOf(state);
    return canBeIn(group, groupOf(now, sceneOf(shownDesign(state)).index)) ? now : NOTHING;
  });
  const highlight = useHighlight((now) => {
    const { index } = sceneOf(shownDesign(editorStore.getState()));
    return now && canBeIn(group, groupOf(now, index)) ? now : null;
  });
  // On its way, a group is drawn as it was. What is marked is about the design, which has it at its goal.
  const isMoving = useMotion() !== null;
  if (isMoving || !index.hasGroup(group)) return null;
  const place: MarkProps = { group, layer, index };
  const isSelected = selection.kind === 'group';
  return (
    <>
      <SelectionMark selection={selection} isJoining={highlight?.kind === 'joinable'} {...place} />
      {highlight && !isSelected && isAboutGroup(highlight) && <OutlineMark {...place} />}
      {highlight && <HighlightMark highlight={highlight} {...place} />}
    </>
  );
});

/** Whether a drag from there moves or turns the group, whatever else is marked. */
const isAboutGroup = ({ kind }: Highlight): boolean => kind !== 'joinable' && kind !== 'joinTo';

const canBeIn = (group: GroupId, marked: GroupId | 'any' | null): boolean =>
  marked === 'any' || marked === group;

/** The group that something is marked in. null if there is nothing to mark. */
function groupOf(marked: Selection | Highlight, index: DesignIndex): GroupId | 'any' | null {
  const ofTile = (tile: TileId) => (index.hasTile(tile) ? index.tile(tile).group.id : null);
  switch (marked.kind) {
    case 'none':
      return null;
    case 'group':
      return marked.group;
    case 'tile':
    case 'vertex':
      return ofTile(marked.tile);
    case 'join':
    case 'joinTo':
      return ofTile(marked.edge.tile);
    case 'edge':
    case 'paletteEdge':
    case 'tileDef':
    case 'joinable':
      return 'any';
    case 'paint':
    case 'strips':
      return null;
    default:
      return assertNever(marked);
  }
}

interface MarkProps extends PlaceProps {
  readonly index: DesignIndex;
}

const isHere = (tile: TileId, { group, layer, index }: MarkProps): boolean =>
  index.hasTile(tile) && index.tile(tile).group.id === group && layerOfTile(index, tile) === layer;

interface SelectionMarkProps extends MarkProps {
  readonly selection: Selection;
  /** Someone drags by an edge. Until it is let go, blue edges are only those that can be joined. */
  readonly isJoining: boolean;
}

function SelectionMark({ selection, isJoining, ...place }: SelectionMarkProps) {
  switch (selection.kind) {
    case 'none':
      return null;
    case 'group':
      return <GroupMark tile={selection.tile} hasOutline={!isJoining} {...place} />;
    case 'tileDef':
      return <CopyMarks def={selection.def} {...place} />;
    case 'edge':
      return (
        <>
          <JoinableMarks picked={selection.edge} {...place} />
          <EdgeMark edge={selection.edge} look="picked" {...place} />
          {selection.onto && <EdgeMark edge={selection.onto} look="picked" {...place} />}
        </>
      );
    case 'paletteEdge':
      return <JoinableMarks picked={selection} {...place} />;
    case 'join':
      return <JoinMark edge={selection.edge} {...place} />;
    default:
      return assertNever(selection);
  }
}

function HighlightMark({ highlight, ...place }: MarkProps & { readonly highlight: Highlight }) {
  switch (highlight.kind) {
    case 'tile':
      return null;
    case 'vertex':
      return <VertexMark tile={highlight.tile} vertex={highlight.vertex} {...place} />;
    case 'edge':
      return <EdgeMark edge={highlight.edge} look="hover" {...place} />;
    case 'join':
      return <JoinMark edge={highlight.edge} {...place} />;
    case 'joinTo':
      return <EdgeMark edge={highlight.edge} look="picked" {...place} />;
    case 'joinable': {
      const { picked, to } = highlight;
      const { index, group } = place;
      const isHeld =
        'tile' in picked && index.hasTile(picked.tile) && index.tile(picked.tile).group.id === group;
      return (
        <>
          {/* A group moves as a whole, so an edge never gets nearer to the others in its own one. */}
          {!isHeld && <JoinableMarks picked={picked} {...place} />}
          {/* The one that is held is marked all the time, which tells this drag from one that only moves a group. */}
          {'tile' in picked && <EdgeMark edge={picked} look="picked" {...place} />}
          {to && <EdgeMark edge={to} look="picked" {...place} />}
        </>
      );
    }
    case 'paint':
    case 'strips':
      return null;
    default:
      return assertNever(highlight);
  }
}

/** The whole group and not the tile under the pointer, because that is what moves, turns and gets selected. */
function OutlineMark({ group, layer }: MarkProps) {
  const ids = layerPathIds(group, layer);
  return (
    <>
      <use href={`#${ids.freeEdges}`} className={line({ look: 'group' })} />
      <use
        href={`#${ids.handles}`}
        className="stroke-(length:--handle-width) stroke-ink-muted [stroke-linecap:round]"
      />
    </>
  );
}

interface GroupMarkProps extends MarkProps {
  readonly tile: TileId | undefined;
  readonly hasOutline: boolean;
}

function GroupMark({ tile, hasOutline, ...place }: GroupMarkProps) {
  const { group, layer, index } = place;
  const ids = layerPathIds(group, layer);
  const edited = useEditor(({ panel }) => panel?.def);
  const isAboutTile =
    tile !== undefined &&
    isHere(tile, place) &&
    (edited ?? index.tile(tile).def.id) === index.tile(tile).def.id;
  return (
    <>
      <use href={`#${ids.tiles}`} className={SELECTED_AREA} />
      {/* A second time, to show whose motif can be edited, or is being edited. */}
      {isAboutTile && index.tiles(group).length > 1 && (
        <path d={outlineInGroup(index.tile(tile))} className={SELECTED_AREA} />
      )}
      {hasOutline && (
        <>
          <use href={`#${ids.freeEdges}`} className={line({ look: 'selected' })} />
          <Handles dots={<use href={`#${ids.handles}`} />} />
        </>
      )}
    </>
  );
}

/** All tiles of one definition. */
function CopyMarks({ def, ...place }: MarkProps & { readonly def: TileDefId }) {
  const copies = place.index
    .tiles(place.group)
    .filter((tile) => tile.def.id === def && isHere(tile.id, place));
  if (copies.length === 0) return null;
  return <path d={copies.map(outlineInGroup).join('')} className={SELECTED_AREA} />;
}

function VertexMark({
  tile,
  vertex,
  ...place
}: MarkProps & { readonly tile: TileId; readonly vertex: number }) {
  if (!isHere(tile, place)) return null;
  const { def, toGroup } = place.index.tile(tile);
  const corner = shapeVertices(def.shape)[vertex];
  if (!corner) return null;
  const { x, y } = apply(toGroup, corner);
  return (
    <circle
      cx={x}
      cy={y}
      className="fill-accent stroke-[calc(var(--screen-px)*2)] stroke-canvas transition-[r] [r:calc(var(--screen-px)*8)] starting:[r:calc(var(--handle-width)/2)]"
    />
  );
}

interface EdgeLineProps {
  readonly edge: EdgeRef;
  readonly look: 'hover' | 'picked';
  readonly index: DesignIndex;
}

const EdgeLine = ({ edge, look, index }: EdgeLineProps) => (
  <path d={segmentsPath([edgeInGroup(index, edge)])} className={line({ look })} />
);

const EdgeMark = ({ edge, look, ...place }: MarkProps & EdgeLineProps) =>
  isHere(edge.tile, place) && hasEdge(place.index, edge) ? (
    <EdgeLine edge={edge} look={look} index={place.index} />
  ) : null;

/** All joins that a click on this one breaks. Edges that are linked where they are can be far away from each other. */
const JoinMark = memo(function JoinMark({ edge, layer, index }: MarkProps & { readonly edge: EdgeRef }) {
  const broken = joinsBrokenAt(index, edge);
  const inFront = broken.filter((join) => layerOfJoin(index, join) === layer);
  const links = inFront.flatMap(({ a, b, planar }): readonly Line<'group'>[] =>
    planar ? [] : [[midpoint(edgeInGroup(index, a)), midpoint(edgeInGroup(index, b))]],
  );
  const edges = [
    ...inFront.flatMap(({ a, planar }) => (planar ? [a] : [])),
    ...broken
      .flatMap(({ a, b, planar }) => (planar ? [] : [a, b]))
      .filter(({ tile }) => layerOfTile(index, tile) === layer),
  ];
  return (
    <>
      {links.length > 0 && <path d={segmentsPath(links)} className={line({ look: 'link' })} />}
      {edges.length > 0 && (
        <path
          d={segmentsPath(edges.map((other) => edgeInGroup(index, other)))}
          className={line({ look: 'break' })}
        />
      )}
    </>
  );
});

const JoinableMarks = memo(function JoinableMarks({
  picked,
  ...place
}: MarkProps & { readonly picked: PickedEdge }) {
  const planar = useEditor((state) => state.switches.planar);
  const edges = joinableEdges(place.index, picked, planar)
    .filter(({ group }) => group.id === place.group)
    .flatMap((here) => here.edges)
    .filter(({ ref }) => isHere(ref.tile, place));
  if (edges.length === 0) return null;
  return <path d={segmentsPath(edges.map((edge) => edge.line))} className={line({ look: 'joinable' })} />;
});
