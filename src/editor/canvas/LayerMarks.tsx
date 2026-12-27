import { cva } from 'class-variance-authority';
import { memo, type ReactNode } from 'react';
import { assertNever, type GroupId, type TileDefId, type TileId } from '../../core/brand.ts';
import { joinsBrokenAt } from '../../core/commands/breakEdge.ts';
import { hasEdge } from '../../core/commands/edges.ts';
import { placeLine } from '../../core/geometry/segment.ts';
import { apply, compose, invert } from '../../core/geometry/space.ts';
import { type Line, midpoint } from '../../core/geometry/vector.ts';
import type { EdgeRef, Join } from '../../core/model/design.ts';
import { type DesignIndex, edgeInGroup } from '../../core/model/designIndex.ts';
import { shapeVertices } from '../../core/model/shape.ts';
import { isDrawn, type TileDef } from '../../core/model/tile.ts';
import { segmentsPath } from '../drawing/paths.ts';
import { selectionOf, shownDesign } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { NOTHING, type Selection } from '../store/mode.ts';
import { isInLayer, layerOfJoin, layerOfTile, layerPathIds, outlineInGroup } from './groupLayers.ts';
import { type Highlight, useHighlight } from './highlights.ts';
import { joinableEdges, type PickedEdge } from './joinable.ts';
import { useMotion } from './motion.ts';
import { sceneOf } from './scene.ts';

const SELECTED_AREA = 'fill-accent/16';
/** Inferred tiles are yellow and stay it. On white, so much yellow would hide the strands if it didn't leave them dark. */
const SELECTED_INFERRED = 'fill-inferred-selected mix-blend-multiply dark:mix-blend-normal';
const selectedArea = (def: TileDef): string => (isDrawn(def) ? SELECTED_AREA : SELECTED_INFERRED);

const line = cva('[stroke-linecap:round]', {
  variants: {
    look: {
      /** The group under the pointer. Not in blue, which is for what is selected or can be joined. */
      group: 'stroke-ink stroke-[calc(var(--edge-width)+var(--screen-px)*1.5)]',
      /** Much thicker than edges are otherwise, because a color alone is hard to see on a thin line. */
      hover: 'stroke-accent stroke-[calc(var(--edge-width)+var(--screen-px)*5)]',
      selected: 'stroke-accent stroke-[calc(var(--edge-width)+var(--screen-px)*2)]',
      /** The edge that waits for another one, and the one that it would be joined to right now. */
      picked: 'stroke-accent stroke-[calc(var(--edge-width)+var(--screen-px)*6)]',
      joinable: 'stroke-accent/75 stroke-[calc(var(--edge-width)+var(--screen-px)*4)]',
      break: 'stroke-edge-break stroke-[calc(var(--edge-width)+var(--screen-px)*5)]',
      /** From one of two linked edges to the other. */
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
    return canBeIn(group, groupsWith(now, sceneOf(shownDesign(state)).index)) ? now : NOTHING;
  });
  const highlight = useHighlight((now) => {
    const { index } = sceneOf(shownDesign(editorStore.getState()));
    return now && canBeIn(group, groupsWith(now, index)) ? now : null;
  });
  // On its way, a group is drawn as it was. What is marked is about the design, which has it at its goal.
  const isMoving = useMotion() !== null;
  if (isMoving || !index.hasGroup(group)) return null;
  const place: MarkProps = { group, layer, index };
  const isSelected = selection.kind === 'group';
  return (
    <>
      <SelectionMark selection={selection} isJoining={highlight?.kind === 'joinable'} {...place} />
      {highlight && !isSelected && isAboutGroup(highlight, place) && <OutlineMark {...place} />}
      {highlight && <HighlightMark highlight={highlight} {...place} />}
    </>
  );
});

/** Whether a drag from there moves or turns this group, whatever else is marked. */
function isAboutGroup(highlight: Highlight, { group, index }: MarkProps): boolean {
  const isIn = (tile: TileId) => index.hasTile(tile) && index.tile(tile).group.id === group;
  switch (highlight.kind) {
    case 'tile':
    case 'vertex':
      return isIn(highlight.tile);
    case 'edge':
    case 'join':
      return isIn(highlight.edge.tile);
    case 'joinTo':
    case 'joinable':
    case 'paint':
    case 'strips':
    case 'line':
    case 'spot':
    case 'relation':
    case 'crop':
      return false;
    default:
      return assertNever(highlight);
  }
}

const canBeIn = (group: GroupId, marked: readonly GroupId[] | 'any'): boolean =>
  marked === 'any' || marked.includes(group);

/** Where something is marked. Empty if there is nothing to mark. */
function groupsWith(marked: Selection | Highlight, index: DesignIndex): readonly GroupId[] | 'any' {
  const ofTile = (tile: TileId) => (index.hasTile(tile) ? [index.tile(tile).group.id] : []);
  switch (marked.kind) {
    case 'none':
      return [];
    case 'group':
      return [marked.group];
    case 'tile':
    case 'vertex':
      return ofTile(marked.tile);
    case 'join': {
      // The other end of a link can be in another group.
      const partner = index.partner(marked.edge)?.edge;
      return [...ofTile(marked.edge.tile), ...(partner ? ofTile(partner.tile) : [])];
    }
    case 'joinTo':
      return ofTile(marked.edge.tile);
    case 'edge':
    case 'paletteEdge':
    case 'tileDef':
    case 'joinable':
      return 'any';
    case 'paint':
    case 'strips':
    case 'line':
    case 'spot':
    case 'relation':
    case 'crop':
      return [];
    default:
      return assertNever(marked);
  }
}

interface MarkProps extends PlaceProps {
  readonly index: DesignIndex;
}

const isHere = (tile: TileId, { group, layer, index }: MarkProps): boolean =>
  isInLayer(index, tile, group, layer);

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
    case 'line':
    case 'spot':
    case 'relation':
    case 'crop':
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
        className="stroke-(length:--handle-width) stroke-ink [stroke-linecap:round]"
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
      <AreaMark {...place} />
      {/* A second time, to show whose motif can be edited, or is being edited. */}
      {isAboutTile && index.tiles(group).length > 1 && (
        <path d={outlineInGroup(index.tile(tile))} className={selectedArea(index.tile(tile).def)} />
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

/** The area of all tiles, which takes a path of its own for each color. */
const AreaMark = memo(function AreaMark(place: MarkProps) {
  const { group, layer, index } = place;
  const tiles = index.tiles(group).filter(({ id }) => isHere(id, place));
  const inferred = tiles.filter(({ def }) => !isDrawn(def));
  if (inferred.length === 0)
    return <use href={`#${layerPathIds(group, layer).tiles}`} className={SELECTED_AREA} />;
  const others = tiles.filter(({ def }) => isDrawn(def));
  return [others, inferred].map(
    (alike) =>
      alike[0] && (
        <path
          key={selectedArea(alike[0].def)}
          d={alike.map(outlineInGroup).join('')}
          className={selectedArea(alike[0].def)}
        />
      ),
  );
});

/** All tiles of one definition. */
function CopyMarks({ def, ...place }: MarkProps & { readonly def: TileDefId }) {
  const copies = place.index
    .tiles(place.group)
    .filter((tile) => tile.def.id === def && isHere(tile.id, place));
  const [first] = copies;
  if (!first) return null;
  return <path d={copies.map(outlineInGroup).join('')} className={selectedArea(first.def)} />;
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

/** All that a click on a joined edge breaks. */
const JoinMark = memo(function JoinMark({ edge, ...place }: MarkProps & { readonly edge: EdgeRef }) {
  const { index, group, layer } = place;
  const [link] = index.partner(edge)?.isLink ? joinsBrokenAt(index, edge) : [];
  if (link) return <LinkMark link={link} {...place} />;
  if (!index.hasTile(edge.tile) || index.tile(edge.tile).group.id !== group) return null;
  const joins = joinsBrokenAt(index, edge).filter((join) => layerOfJoin(index, join) === layer);
  if (joins.length === 0) return null;
  return (
    <path d={segmentsPath(joins.map(({ a }) => edgeInGroup(index, a)))} className={line({ look: 'break' })} />
  );
});

/** The two edges can be far away from each other, so a line shows which ones belong together. */
function LinkMark({ link: { a, b }, ...place }: MarkProps & { readonly link: Join }) {
  const { index, group } = place;
  const inThisGroup = ({ tile, edge }: EdgeRef): Line<'group'> => {
    const other = index.tile(tile).group;
    const line = edgeInGroup(index, { tile, edge });
    if (other.id === group) return line;
    return placeLine(compose(invert(index.group(group).toCanvas), other.toCanvas), line);
  };
  const here = [a, b].filter(({ tile }) => isHere(tile, place));
  // Once, and in front of both.
  const heightOf = ({ tile }: EdgeRef) => {
    const { group: own } = index.tile(tile);
    return [index.design.groups.indexOf(own), layerOfTile(index, tile)] as const;
  };
  const [[groupA, layerA], [groupB, layerB]] = [heightOf(a), heightOf(b)];
  const front = groupA > groupB || (groupA === groupB && layerA >= layerB) ? a : b;
  const between: Line<'group'> = [midpoint(inThisGroup(a)), midpoint(inThisGroup(b))];
  return (
    <>
      {here.includes(front) && <path d={segmentsPath([between])} className={line({ look: 'link' })} />}
      {here.length > 0 && (
        <path d={segmentsPath(here.map(inThisGroup))} className={line({ look: 'break' })} />
      )}
    </>
  );
}

const JoinableMarks = memo(function JoinableMarks({
  picked,
  ...place
}: MarkProps & { readonly picked: PickedEdge }) {
  const linking = useEditor((state) => state.switches.linking);
  const edges = joinableEdges(place.index, picked, linking)
    .filter(({ group }) => group.id === place.group)
    .flatMap((here) => here.edges)
    .filter(({ ref }) => isHere(ref.tile, place));
  if (edges.length === 0) return null;
  return <path d={segmentsPath(edges.map((edge) => edge.line))} className={line({ look: 'joinable' })} />;
});
