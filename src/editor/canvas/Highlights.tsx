import { cva } from 'class-variance-authority';
import { assertNever, type GroupId } from '../../core/brand.ts';
import { apply } from '../../core/geometry/space.ts';
import { type DesignIndex, edgeInGroup } from '../../core/model/designIndex.ts';
import { shapeVertices } from '../../core/model/shape.ts';
import { matrix, polygonPath, segmentsPath } from '../drawing/paths.ts';
import { selectionOf, shownDesign } from '../store/editorState.ts';
import { useEditor } from '../store/editorStore.ts';
import type { Selection } from '../store/mode.ts';
import { groupPathIds } from './GroupDrawing.tsx';
import { type Highlight, useHighlights } from './highlights.ts';
import { sceneOf } from './scene.ts';

const area = cva('', {
  variants: { tone: { hover: 'fill-accent/8', selected: 'fill-accent/16', break: '' } },
});
const line = cva('stroke-[calc(var(--edge-width)+var(--screen-px)*2)] [stroke-linecap:round]', {
  variants: { tone: { hover: 'stroke-accent/60', selected: 'stroke-accent', break: 'stroke-edge-break' } },
});

/** In front of all tiles, in canvas coordinates. */
export function Highlights() {
  const { index } = useEditor((state) => sceneOf(shownDesign(state)));
  const selected = selectionHighlight(useEditor(selectionOf));
  return [...(selected ? [selected] : []), ...useHighlights()].map((highlight) => {
    const group = groupOf(highlight, index);
    if (!group) return null;
    return (
      // With the name of the group, so that it moves along when the group is lifted.
      <g key={JSON.stringify(highlight)} data-group={group} transform={matrix(index.group(group).toCanvas)}>
        <HighlightShape highlight={highlight} index={index} />
      </g>
    );
  });
}

interface HighlightShapeProps {
  readonly highlight: Highlight;
  readonly index: DesignIndex;
}

function HighlightShape({ highlight, index }: HighlightShapeProps) {
  const { kind, tone } = highlight;
  switch (kind) {
    case 'group': {
      const ids = groupPathIds({ id: highlight.group });
      return (
        <>
          <use href={`#${ids.tiles}`} className={area({ tone })} />
          <use href={`#${ids.freeEdges}`} className={line({ tone })} />
        </>
      );
    }
    case 'tile': {
      const { def, toGroup } = index.tile(highlight.tile);
      const corners = shapeVertices(def.shape).map((corner) => apply(toGroup, corner));
      return <path d={polygonPath(corners)} className={area({ tone })} />;
    }
    case 'edge':
      return <path d={segmentsPath([edgeInGroup(index, highlight.edge)])} className={line({ tone })} />;
    case 'vertex': {
      const { def, toGroup } = index.tile(highlight.tile);
      const corner = shapeVertices(def.shape)[highlight.vertex];
      if (!corner) return null;
      const { x, y } = apply(toGroup, corner);
      return <circle cx={x} cy={y} className="fill-accent [r:calc(var(--screen-px)*5)]" />;
    }
    default:
      return assertNever(kind);
  }
}

/** null for something that was deleted since. */
function groupOf(highlight: Highlight, index: DesignIndex): GroupId | null {
  if (highlight.kind === 'group') return index.hasGroup(highlight.group) ? highlight.group : null;
  const tile = highlight.kind === 'edge' ? highlight.edge.tile : highlight.tile;
  return index.hasTile(tile) ? index.tile(tile).group.id : null;
}

/** The palette shows what is selected there. */
function selectionHighlight(selection: Selection): Highlight | null {
  switch (selection.kind) {
    case 'group':
    case 'edge':
      return { ...selection, tone: 'selected' };
    case 'none':
    case 'tileDef':
    case 'paletteEdge':
      return null;
    default:
      return assertNever(selection);
  }
}
