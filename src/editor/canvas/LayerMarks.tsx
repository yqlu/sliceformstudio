import { cva } from 'class-variance-authority';
import { memo, type ReactNode } from 'react';
import { assertNever, type GroupId, type TileDefId, type TileId } from '../../core/brand.ts';
import { joinsBrokenAt } from '../../core/commands/breakEdge.ts';
import { hasEdge } from '../../core/commands/edges.ts';
import { type Cut, seamAround } from '../../core/commands/seam.ts';
import { gapsLike } from '../../core/gap/filler.ts';
import { type Gap, gapAt } from '../../core/gap/gaps.ts';
import { placeLine } from '../../core/geometry/segment.ts';
import { apply, compose, invert } from '../../core/geometry/space.ts';
import { type Line, midpoint } from '../../core/geometry/vector.ts';
import type { EdgeRef, Join } from '../../core/model/design.ts';
import { type DesignIndex, edgeInGroup, edgeKey } from '../../core/model/designIndex.ts';
import { shapeVertices } from '../../core/model/shape.ts';
import { isDrawn, type TileDef } from '../../core/model/tile.ts';
import { polygonPath, segmentsPath } from '../drawing/paths.ts';
import { selectionOf, shownDesign } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { NOTHING, type Selection } from '../store/mode.ts';
import { isInLayer, layerOfJoin, layerOfTile, layerPathIds, outlineInGroup } from './groupLayers.ts';
import { type Highlight, useHighlight } from './highlights.ts';
import { joinableEdges, type PickedEdge } from './joinable.ts';
import { useMotion } from './motion.ts';
import { sceneOf } from './scene.ts';
import { seamOf } from './seams.ts';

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
      /** What the app suggests for a seam. */
      suggested:
        'stroke-edge-break stroke-[calc(var(--edge-width)+var(--screen-px)*3)] [stroke-dasharray:calc(var(--screen-px)*2)_calc(var(--screen-px)*9)]',
      /** Around the gaps that the same tile fills. */
      alike:
        'stroke-accent stroke-[calc(var(--edge-width)+var(--screen-px))] [stroke-dasharray:calc(var(--screen-px)*5)_calc(var(--screen-px)*6)]',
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
  const motion = useMotion();
  // Tiles that come together are drawn as they were until then, and what is marked is about the design, which has them joined.
  if ((motion && motion.drawn.groups !== index.design.groups) || !index.hasGroup(group)) return null;
  const place: MarkProps = { group, layer, index };
  const selected = <SelectionMark selection={selection} highlight={highlight} {...place} />;
  if (motion || !highlight) return selected;
  // Whoever is about to pick the next edge passes many tiles, and an outline that comes and goes would only be in the way.
  const isInHand = selection.kind === 'group' || selection.kind === 'seam';
  return (
    <>
      {/* While the pointer is on an edge for a seam, all of it looks as after a click. */}
      {!(selection.kind === 'seam' && highlight.kind === 'seam') && selected}
      {!isInHand && isAboutGroup(highlight, place) && <OutlineMark {...place} />}
      <HighlightMark highlight={highlight} {...place} />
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
    case 'gap':
    case 'seam':
    case 'moreTiles':
    case 'detach':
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
    case 'seam':
    case 'detach':
      return [marked.group];
    case 'tile':
    case 'moreTiles':
    case 'vertex':
      return ofTile(marked.tile);
    case 'join': {
      // The other end of a link can be in another group.
      const partner = index.partner(marked.edge)?.edge;
      return [...ofTile(marked.edge.tile), ...(partner ? ofTile(partner.tile) : [])];
    }
    case 'joinTo':
    case 'gap':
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
  readonly highlight: Highlight | null;
}

function SelectionMark({ selection, highlight, ...place }: SelectionMarkProps) {
  switch (selection.kind) {
    case 'none':
      return null;
    case 'group':
      return (
        <GroupMark
          tiles={selection.tiles ?? []}
          clickable={highlight?.kind === 'moreTiles' ? highlight.tile : null}
          // While someone drags by an edge, blue edges are only those that can be joined.
          hasOutline={highlight?.kind !== 'joinable'}
          {...place}
        />
      );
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
    case 'gap':
      return <SelectedGapMark edge={selection.edge} {...place} />;
    case 'seam':
      return <SeamMark cut={selection.cut} {...place} />;
    default:
      return assertNever(selection);
  }
}

function HighlightMark({ highlight, ...place }: MarkProps & { readonly highlight: Highlight }) {
  switch (highlight.kind) {
    case 'tile':
    // This changes how the selected group looks.
    case 'moreTiles':
      return null;
    case 'detach':
      return <BorderMark tiles={highlight.tiles} {...place} />;
    case 'vertex':
      return <VertexMark tile={highlight.tile} vertex={highlight.vertex} {...place} />;
    case 'edge':
      return <EdgeMark edge={highlight.edge} look="hover" {...place} />;
    case 'join':
      return <JoinMark edge={highlight.edge} {...place} />;
    case 'joinTo':
      return <EdgeMark edge={highlight.edge} look="picked" {...place} />;
    case 'gap':
      return <GapUnderPointer edge={highlight.edge} {...place} />;
    case 'seam':
      return highlight.cut && <SeamMark cut={highlight.cut} {...place} />;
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
  /** Those that are selected. */
  readonly tiles: readonly TileId[];
  /** The one that a click would select too, or let go of. */
  readonly clickable: TileId | null;
  readonly hasOutline: boolean;
}

function GroupMark({ tiles, clickable, hasOutline, ...place }: GroupMarkProps) {
  const { group, layer, index } = place;
  const ids = layerPathIds(group, layer);
  const all = index.tiles(group);
  const isMarked = (tile: TileId) => tile === clickable || tiles.includes(tile);
  return (
    <>
      <AreaMark {...place} />
      {/* A second time, so that they stand out from the group. Halfway to that if a click would change it. */}
      {all.length > 1 &&
        all
          .filter(({ id }) => isMarked(id) && isHere(id, place))
          .map((tile) => (
            <path
              key={tile.id}
              d={outlineInGroup(tile)}
              className={`${selectedArea(tile.def)} ${tile.id === clickable ? 'opacity-50' : ''}`}
            />
          ))}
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

/** All that a click breaks if there is only one way to take two tiles apart. */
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

interface GapMarkProps extends MarkProps {
  readonly edge: EdgeRef;
}

/** In front of all tiles around it. */
const isGapHere = (gap: Gap, { group, layer, index }: MarkProps): boolean =>
  gap.group === group && Math.max(...gap.edges.map(({ tile }) => layerOfTile(index, tile))) === layer;

/** Dark, as the outline of a group under the pointer. */
function GapUnderPointer({ edge, ...place }: GapMarkProps) {
  const gap = gapAt(place.index, edge);
  // As a group, it looks the same as before if it is selected.
  const isSelected = useEditor((state) => {
    const selection = selectionOf(state);
    return selection.kind === 'gap' && gapAt(place.index, selection.edge) === gap;
  });
  if (!gap || isSelected || !isGapHere(gap, place)) return null;
  return <path d={polygonPath(gap.corners)} className={`fill-ink/6 ${line({ look: 'group' })}`} />;
}

/** The selected one, and dashed those that can be filled along with it. */
const SelectedGapMark = memo(function SelectedGapMark({ edge, ...place }: GapMarkProps) {
  const gap = gapAt(place.index, edge);
  if (!gap) return null;
  const others = gapsLike(place.index, gap).filter((other) => other !== gap && isGapHere(other, place));
  return (
    <>
      {others.length > 0 && (
        <path
          d={others.map(({ corners }) => polygonPath(corners)).join('')}
          className={line({ look: 'alike' })}
        />
      )}
      {isGapHere(gap, place) && (
        <path d={polygonPath(gap.corners)} className={`${SELECTED_AREA} ${line({ look: 'selected' })}`} />
      )}
    </>
  );
});

/** Where "Break" splits a group: solid what someone picked, and dashed what the app suggests. */
const SeamMark = memo(function SeamMark({ cut, ...place }: MarkProps & { readonly cut: Cut }) {
  const { index } = place;
  const seam = seamOf(index, cut);
  const picked = seam?.picked ?? pickedJoins(index, cut);
  const isPicked = new Set(picked.map(({ a }) => edgeKey(a)));
  const suggested = seam?.joins.filter(({ a }) => !isPicked.has(edgeKey(a))) ?? [];
  return (
    <>
      <JoinLines joins={suggested} look="suggested" {...place} />
      <JoinLines joins={picked} look="break" {...place} />
    </>
  );
});

/** Where "Detach" takes tiles off. */
const BorderMark = memo(function BorderMark({
  tiles,
  ...place
}: MarkProps & { readonly tiles: readonly TileId[] }) {
  return <JoinLines joins={seamAround(place.index, tiles)?.joins ?? []} look="break" {...place} />;
});

interface JoinLinesProps extends MarkProps {
  readonly joins: readonly Join[];
  readonly look: 'suggested' | 'break';
}

function JoinLines({ joins, look, layer, index }: JoinLinesProps) {
  const lines = joins
    .filter((join) => layerOfJoin(index, join) === layer)
    .map(({ a }) => edgeInGroup(index, a));
  return lines.length > 0 && <path d={segmentsPath(lines)} className={line({ look })} />;
}

/** If no seam runs through all of them. */
const pickedJoins = (index: DesignIndex, { edges }: Cut): readonly Join[] =>
  edges.flatMap((a) => {
    const partner = index.partner(a);
    return partner ? [{ a, b: partner.edge }] : [];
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
