import { cva } from 'class-variance-authority';
import { Fragment, memo, type ReactNode } from 'react';
import { assertNever, type GroupId, type TileDefId } from '../../core/brand.ts';
import { joinsBrokenAt } from '../../core/commands/breakEdge.ts';
import { hasEdge } from '../../core/commands/edges.ts';
import { apply } from '../../core/geometry/space.ts';
import { type Line, midpoint } from '../../core/geometry/vector.ts';
import { type DesignIndex, edgeInGroup } from '../../core/model/designIndex.ts';
import { shapeVertices } from '../../core/model/shape.ts';
import { dotsPath, matrix, segmentsPath } from '../drawing/paths.ts';
import { selectionOf, shownDesign } from '../store/editorState.ts';
import { useEditor } from '../store/editorStore.ts';
import type { Selection } from '../store/mode.ts';
import { cornersInGroup, groupPathIds, outlineInGroup } from './GroupDrawing.tsx';
import { type Highlight, useHighlight } from './highlights.ts';
import { joinableEdges, type PickedEdge } from './joinable.ts';
import { sceneOf } from './scene.ts';

const area = cva('', { variants: { look: { hover: 'fill-accent/8', selected: 'fill-accent/16' } } });
const line = cva('[stroke-linecap:round]', {
  variants: {
    look: {
      /** Much thicker than edges are otherwise, because a color alone is hard to see on a thin line. */
      hover: 'stroke-accent stroke-[calc(var(--edge-width)+var(--screen-px)*5)]',
      selected: 'stroke-accent stroke-[calc(var(--edge-width)+var(--screen-px)*2)]',
      /** The edge that waits for another one, and the one that it would be joined to right now. */
      picked: 'stroke-accent stroke-[calc(var(--edge-width)+var(--screen-px)*6)]',
      joinable: 'stroke-accent/40 stroke-[calc(var(--edge-width)+var(--screen-px)*4)]',
      break: 'stroke-edge-break stroke-[calc(var(--edge-width)+var(--screen-px)*5)]',
      /** From one of two joined edges to the other. */
      link: 'stroke-edge-break stroke-(length:--edge-width) [stroke-dasharray:calc(var(--screen-px)*4)]',
    },
  },
});

/** The handles of what is selected or under the pointer: rings, so that they stand out from a thick outline too. */
const Handles = ({ dots }: { readonly dots: ReactNode }) => (
  <g className="[stroke-linecap:round]">
    <g className="stroke-[calc(var(--handle-width)+var(--screen-px)*2)] stroke-accent">{dots}</g>
    <g className="stroke-[calc(var(--handle-width)-var(--screen-px))] stroke-canvas">{dots}</g>
  </g>
);

/** In front of all tiles. */
export function Highlights() {
  const { index } = useEditor((state) => sceneOf(shownDesign(state)));
  const selection = useEditor(selectionOf);
  const highlight = useHighlight();
  return (
    <>
      <SelectionMark selection={selection} index={index} />
      {highlight && <HighlightMark highlight={highlight} index={index} />}
    </>
  );
}

interface SelectionMarkProps {
  readonly selection: Selection;
  readonly index: DesignIndex;
}

const SelectionMark = memo(function SelectionMark({ selection, index }: SelectionMarkProps) {
  switch (selection.kind) {
    case 'none':
      return null;
    case 'group':
      return <GroupMark group={selection.group} index={index} />;
    case 'tileDef':
      return <CopyMarks def={selection.def} index={index} />;
    case 'edge':
      return (
        <>
          <JoinableMarks picked={selection.edge} index={index} />
          <EdgeMark edge={selection.edge} look="picked" index={index} />
          {selection.onto && <EdgeMark edge={selection.onto} look="picked" index={index} />}
        </>
      );
    case 'paletteEdge':
      return <JoinableMarks picked={selection} index={index} />;
    case 'join':
      return <JoinMark edge={selection.edge} index={index} />;
    default:
      return assertNever(selection);
  }
});

function HighlightMark({ highlight, index }: { readonly highlight: Highlight; readonly index: DesignIndex }) {
  switch (highlight.kind) {
    case 'tile':
      return <TileMark tile={highlight.tile} index={index} />;
    case 'vertex':
      return <VertexMark tile={highlight.tile} vertex={highlight.vertex} index={index} />;
    case 'edge':
      return <EdgeMark edge={highlight.edge} look="hover" index={index} />;
    case 'join':
      return <JoinMark edge={highlight.edge} index={index} />;
    case 'joinTo':
      return <EdgeMark edge={highlight.edge} look="picked" index={index} />;
    case 'joinable':
      return (
        <>
          <JoinableMarks picked={highlight.picked} index={index} />
          {highlight.to && <EdgeMark edge={highlight.to} look="picked" index={index} />}
        </>
      );
    default:
      return assertNever(highlight);
  }
}

interface InGroupProps {
  readonly group: GroupId;
  readonly index: DesignIndex;
  readonly children: ReactNode;
}

/** In the coordinates of a group, and with its name, so that it moves along when the group is lifted. */
const InGroup = ({ group, index, children }: InGroupProps) => (
  <g data-group={group} transform={matrix(index.group(group).toCanvas)}>
    {children}
  </g>
);

function GroupMark({ group, index }: Omit<InGroupProps, 'children'>) {
  if (!index.hasGroup(group)) return null;
  return (
    <InGroup group={group} index={index}>
      {groupPathIds(index, index.group(group)).map((ids) => (
        <Fragment key={ids.tiles}>
          <use href={`#${ids.tiles}`} className={area({ look: 'selected' })} />
          <use href={`#${ids.freeEdges}`} className={line({ look: 'selected' })} />
          <Handles dots={<use href={`#${ids.handles}`} />} />
        </Fragment>
      ))}
    </InGroup>
  );
}

/** All tiles of one definition. */
const CopyMarks = ({ def, index }: { readonly def: TileDefId; readonly index: DesignIndex }) =>
  index.design.groups.map(({ id }) => {
    const copies = index.tiles(id).filter((tile) => tile.def.id === def);
    if (copies.length === 0) return null;
    return (
      <InGroup key={id} group={id} index={index}>
        <path d={copies.map(outlineInGroup).join('')} className={area({ look: 'selected' })} />
      </InGroup>
    );
  });

type TargetProps<K extends Highlight['kind']> = Omit<Extract<Highlight, { kind: K }>, 'kind'> & {
  readonly index: DesignIndex;
};

function TileMark({ tile, index }: TargetProps<'tile'>) {
  if (!index.hasTile(tile)) return null;
  const placed = index.tile(tile);
  return (
    <InGroup group={placed.group.id} index={index}>
      <path d={outlineInGroup(placed)} className={area({ look: 'hover' })} />
      <Handles dots={<path d={dotsPath(cornersInGroup(placed))} />} />
    </InGroup>
  );
}

function VertexMark({ tile, vertex, index }: TargetProps<'vertex'>) {
  if (!index.hasTile(tile)) return null;
  const { def, toGroup, group } = index.tile(tile);
  const corner = shapeVertices(def.shape)[vertex];
  if (!corner) return null;
  const { x, y } = apply(toGroup, corner);
  return (
    <InGroup group={group.id} index={index}>
      <circle
        cx={x}
        cy={y}
        className="fill-accent stroke-[calc(var(--screen-px)*2)] stroke-canvas transition-[r] [r:calc(var(--screen-px)*8)] starting:[r:calc(var(--handle-width)/2)]"
      />
    </InGroup>
  );
}

interface EdgeMarkProps extends TargetProps<'edge'> {
  readonly look: 'hover' | 'picked';
}

function EdgeMark({ edge, look, index }: EdgeMarkProps) {
  if (!hasEdge(index, edge)) return null;
  return (
    <InGroup group={index.tile(edge.tile).group.id} index={index}>
      <path d={segmentsPath([edgeInGroup(index, edge)])} className={line({ look })} />
    </InGroup>
  );
}

/** All joins that a click on this one breaks. Edges that are linked where they are can be far away from each other. */
const JoinMark = memo(function JoinMark({ edge, index }: TargetProps<'join'>) {
  const broken = joinsBrokenAt(index, edge).map(({ a, b, planar }) => {
    return { planar, edges: [edgeInGroup(index, a), edgeInGroup(index, b)] as const };
  });
  if (broken.length === 0) return null;
  const links = broken.flatMap(({ planar, edges: [one, other] }): readonly Line<'group'>[] =>
    planar ? [] : [[midpoint(one), midpoint(other)]],
  );
  return (
    <InGroup group={index.tile(edge.tile).group.id} index={index}>
      {links.length > 0 && <path d={segmentsPath(links)} className={line({ look: 'link' })} />}
      <path d={segmentsPath(broken.flatMap(({ edges }) => edges))} className={line({ look: 'break' })} />
    </InGroup>
  );
});

interface JoinableMarksProps {
  readonly picked: PickedEdge;
  readonly index: DesignIndex;
}

const JoinableMarks = memo(function JoinableMarks({ picked, index }: JoinableMarksProps) {
  const planar = useEditor((state) => state.switches.planar);
  return joinableEdges(index, picked, planar).map(({ group, edges }) => (
    <InGroup key={group.id} group={group.id} index={index}>
      <path d={segmentsPath(edges.map((edge) => edge.line))} className={line({ look: 'joinable' })} />
    </InGroup>
  ));
});
