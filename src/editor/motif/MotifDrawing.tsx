import { useMemo, useState } from 'react';
import { type Affine, apply, type Point } from '../../core/geometry/space.ts';
import { add, direction, type Line, midpoint, norm, scale } from '../../core/geometry/vector.ts';
import { shapeEdges } from '../../core/model/shape.ts';
import type { CustomTemplate, TileDef } from '../../core/model/tile.ts';
import { edgePairs } from '../../core/pattern/customTemplate.ts';
import type { Strand } from '../../core/pattern/strand.ts';
import { matrix, outlinePath, segmentsPath, strandsPath } from '../drawing/paths.ts';
import { tileFill } from '../drawing/tileFill.ts';
import { ControlPoints } from './ControlPoints.tsx';
import { type DrawingSize, drawingFrame } from './drawingFrame.ts';
import { leavesTile } from './problem.ts';
import { handleFrame } from './templates.ts';
import { useSize } from './useSize.ts';

interface MotifDrawingProps {
  readonly def: TileDef;
  readonly strands: readonly Strand[];
  /** The patterns of a Custom motif that can be changed. */
  readonly selected: readonly number[];
  /** Someone chooses the edges that the selected patterns start from. */
  readonly isAboutEdges: boolean;
  /** Someone clicked on a strand of this pattern. */
  readonly onPick: (template: number, isAdded: boolean) => void;
  readonly onMovePoint: (template: number, point: number, to: Point<'tile'>) => void;
  /** Called before a drag. Returns a function that puts everything back. */
  readonly onHold: () => () => void;
}

/** The tile, as large as there is room. */
export function MotifDrawing(props: MotifDrawingProps) {
  const [element, size] = useSize();
  return (
    <div ref={element} className="size-full">
      {size && <Drawing {...props} size={size} />}
    </div>
  );
}

/**
 * The tile as it is everywhere else. Blue is only what is selected or can be grabbed: the control points, the strands of the
 * selected patterns if there are others, and the edges that they start from while those are being chosen. Strands that leave
 * the tile are red.
 */
function Drawing(props: MotifDrawingProps & { readonly size: DrawingSize }) {
  const { def, strands, selected, isAboutEdges, size, onPick, onMovePoint, onHold } = props;
  const { shape, motif } = def;
  const templates = motif.kind === 'custom' ? motif.templates : [];
  const chosen = templates.filter((_, i) => selected.includes(i));
  const fitting = drawingFrame(def, chosen.flatMap(pointsOnTile(def)), size);
  /** During a drag, nothing but the control point moves. */
  const [held, setHeld] = useState<Affine<'tile', 'screen'> | null>(null);
  const frame = held ?? fitting;
  /** What one px of the drawing is on the tile. */
  const px = 1 / Math.hypot(frame.a, frame.b);

  const edges = shapeEdges(shape);
  const starts = chosen.flatMap(({ edges: some }) => edgePairs(some, edges.length).map(({ start }) => start));
  const looks = useMemo(
    () => strands.map((strand) => lookOf(def, strand, templates.length > 1 ? selected : [])),
    [def, strands, selected, templates.length],
  );
  const pathOf = (look: Look) => strandsPath(strands.filter((_, i) => looks[i] === look));
  return (
    // biome-ignore lint/a11y/useSemanticElements: an SVG has no element for a group with a name
    <svg
      role="group"
      aria-label="Drawing of the tile"
      viewBox={`${-size.width / 2} ${-size.height / 2} ${size.width} ${size.height}`}
      className="size-full fill-none [stroke-linecap:round] [stroke-linejoin:round]"
    >
      <g aria-hidden transform={matrix(frame)}>
        <path d={outlinePath(shape)} className={tileFill(def)} />
        {LOOKS.map((look) => (
          <path
            key={look}
            data-strands={look}
            d={pathOf(look)}
            className={STROKES[look]}
            strokeWidth={(look === 'outside' ? 2.5 : 1.5) * px}
          />
        ))}
        <path d={outlinePath(shape)} className="stroke-edge-free" strokeWidth={2 * px} />
        {isAboutEdges && (
          <path
            data-starts
            d={segmentsPath(edges.filter((_, i) => starts.some((start) => start === i)))}
            className="stroke-accent"
            strokeWidth={4 * px}
          />
        )}
        {templates.map((_, i) => (
          <path
            // biome-ignore lint/suspicious/noArrayIndexKey: patterns have no name but their number
            key={i}
            d={strandsPath(strands.filter(({ template }) => template === i))}
            onPointerDown={({ shiftKey, ctrlKey, metaKey }) => onPick(i, shiftKey || ctrlKey || metaKey)}
            className="cursor-pointer stroke-transparent"
            strokeWidth={12 * px}
          />
        ))}
      </g>
      {isAboutEdges && <EdgeNumbers edges={edges.map(([a, b]) => [apply(frame, a), apply(frame, b)])} />}
      <ControlPoints
        shape={shape}
        templates={templates}
        selected={selected}
        frame={frame}
        size={size}
        onMove={onMovePoint}
        onHold={() => {
          setHeld(frame);
          return onHold();
        }}
        onRelease={() => setHeld(null)}
      />
    </svg>
  );
}

const pointsOnTile =
  ({ shape }: TileDef) =>
  (template: CustomTemplate): readonly Point<'tile'>[] => {
    const onTile = handleFrame(shape, template);
    return template.controlPoints.map((point) => apply(onTile, point));
  };

/** The last ones are in front. */
const LOOKS = ['plain', 'selected', 'outside'] as const;
type Look = (typeof LOOKS)[number];

const STROKES: Readonly<Record<Look, string>> = {
  plain: 'stroke-strand',
  selected: 'stroke-accent',
  outside: 'stroke-danger',
};

function lookOf(def: TileDef, strand: Strand, selected: readonly number[]): Look {
  if (leavesTile(def, strand)) return 'outside';
  return strand.template !== undefined && selected.includes(strand.template) ? 'selected' : 'plain';
}

/** px between an edge and its number. */
const NUMBER_DISTANCE = 13;

function EdgeNumbers({ edges }: { readonly edges: readonly Line<'screen'>[] }) {
  return edges.map((edge, i) => {
    const along = direction(edge);
    // Vertices go round clockwise, so the outside is on the left.
    const outwards = scale({ x: along.y, y: -along.x }, NUMBER_DISTANCE / norm(along));
    const { x, y } = add(midpoint(edge), outwards);
    return (
      <text
        // biome-ignore lint/suspicious/noArrayIndexKey: an edge is its number
        key={i}
        aria-hidden
        x={x}
        y={y}
        className="fill-ink-muted text-small [dominant-baseline:central] [text-anchor:middle]"
      >
        {i}
      </text>
    );
  });
}
