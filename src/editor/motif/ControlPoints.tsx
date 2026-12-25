import { type KeyboardEvent, type PointerEvent, useEffect, useId, useRef } from 'react';
import { type Affine, apply, invert, type Point } from '../../core/geometry/space.ts';
import { add, distance, subtract } from '../../core/geometry/vector.ts';
import type { CustomTemplate, TileShape } from '../../core/model/tile.ts';
import { segmentsPath } from '../drawing/paths.ts';
import { type DrawingSize, keptInView } from './drawingFrame.ts';
import { handleFrame } from './templates.ts';

/** px on the tile, where a normal edge has 50. */
const KEY_STEP = 0.5;

const ARROWS: Readonly<Record<string, Point<'screen'>>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

interface ControlPointsProps {
  readonly shape: TileShape;
  readonly templates: readonly CustomTemplate[];
  readonly selected: readonly number[];
  readonly frame: Affine<'tile', 'screen'>;
  readonly size: DrawingSize;
  readonly onMove: (template: number, point: number, to: Point<'tile'>) => void;
  /** Between the start and the end of a drag, the drawing has to stay as it is. */
  readonly onHold: (isHeld: boolean) => void;
}

/** The control points of the selected patterns, on the first strand of each. */
export function ControlPoints(props: ControlPointsProps) {
  const { shape, templates, selected, frame, size, onMove, onHold } = props;
  const helpId = useId();
  return (
    <>
      <desc id={helpId}>Drag it or use the arrow keys. With Shift, the steps are larger.</desc>
      {templates.map((template, number) => {
        if (!selected.includes(number)) return null;
        const onTile = handleFrame(shape, template);
        const places = template.controlPoints.map((point) => apply(frame, apply(onTile, point)));
        const start = apply(frame, apply(onTile, { x: 0, y: 0 }));
        const pieces = places.map((to, i) => [places[i - 1] ?? start, to] as const);
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: patterns have no name but their number
          <g key={number}>
            <path d={segmentsPath(pieces)} className="pointer-events-none stroke-accent" strokeWidth={3} />
            {places.map((at, i) => (
              <ControlPoint
                // biome-ignore lint/suspicious/noArrayIndexKey: as above
                key={i}
                at={at}
                label={`Control point ${i + 1}${templates.length > 1 ? ` of pattern ${number + 1}` : ''}`}
                position={template.controlPoints[i] ?? { x: 0, y: 0 }}
                helpId={helpId}
                step={KEY_STEP * Math.hypot(frame.a, frame.b)}
                size={size}
                onMove={(to) => onMove(number, i, apply(invert(frame), to))}
                onHold={onHold}
              />
            ))}
          </g>
        );
      })}
    </>
  );
}

interface ControlPointProps {
  readonly at: Point<'screen'>;
  readonly label: string;
  readonly position: Point<'edge'>;
  readonly helpId: string;
  /** px in the drawing for an arrow key. */
  readonly step: number;
  readonly size: DrawingSize;
  readonly onMove: (to: Point<'screen'>) => void;
  readonly onHold: (isHeld: boolean) => void;
}

function ControlPoint(props: ControlPointProps) {
  const { at, label, position, helpId, step, size, onMove, onHold } = props;
  const held = useRef<{
    readonly from: Point<'screen'>;
    /** From the pointer to the middle of the control point, which stays the same during a drag. */
    readonly grip: Point<'screen'>;
  } | null>(null);
  const element = useRef<SVGGElement>(null);
  useEffect(() => {
    const point = element.current;
    // Otherwise a finger scrolls the panel. The CSS property for that doesn't work for parts of an SVG.
    const keepFromScrolling = (event: TouchEvent) => event.preventDefault();
    point?.addEventListener('touchstart', keepFromScrolling, { passive: false });
    return () => point?.removeEventListener('touchstart', keepFromScrolling);
  }, []);
  const press = (event: PointerEvent<SVGGElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    held.current = { from: at, grip: subtract(at, pointerAt(event)) };
    onHold(true);
  };
  const drag = (event: PointerEvent<SVGGElement>) => {
    if (!held.current) return;
    const to = keptInView(add(pointerAt(event), held.current.grip), size);
    // A click is no change, even if the mouse trembles.
    if (distance(to, at) >= 0.5) onMove(to);
  };
  const release = () => {
    if (!held.current) return;
    held.current = null;
    onHold(false);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && held.current) {
      // It is for the drag, and not for the panel.
      event.stopPropagation();
      onMove(held.current.from);
      release();
    }
    const arrow = ARROWS[event.key];
    if (!arrow || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    const by = step * (event.shiftKey ? 10 : 1);
    onMove({ x: at.x + arrow.x * by, y: at.y + arrow.y * by });
  };
  const across = position.x.toFixed(2);
  return (
    <g
      ref={element}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-describedby={helpId}
      aria-valuenow={Number(across)}
      aria-valuetext={`${across} along the edge, ${position.y.toFixed(2)} into the tile`}
      transform={`translate(${at.x} ${at.y})`}
      onPointerDown={press}
      onPointerMove={drag}
      onPointerUp={release}
      onLostPointerCapture={release}
      onKeyDown={onKeyDown}
      className="group cursor-move outline-none"
    >
      <circle className="fill-transparent [r:14px] pointer-coarse:[r:22px]" />
      <circle r={10} className="stroke-2 stroke-transparent group-focus-visible:stroke-accent" />
      <circle r={6} className="fill-popup stroke-2 stroke-accent group-hover:fill-accent-soft" />
    </g>
  );
}

/** In the coordinates of the drawing. */
function pointerAt({ currentTarget, clientX, clientY }: PointerEvent<SVGGElement>): Point<'screen'> {
  const toWindow = currentTarget.ownerSVGElement?.getScreenCTM();
  const { x, y } = new DOMPoint(clientX, clientY).matrixTransform(toWindow?.inverse());
  return { x, y };
}
