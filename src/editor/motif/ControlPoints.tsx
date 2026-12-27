import { type KeyboardEvent, type PointerEvent as ReactPointerEvent, useEffect, useId, useRef } from 'react';
import { type Affine, apply, invert, type Point } from '../../core/geometry/space.ts';
import { add, subtract } from '../../core/geometry/vector.ts';
import type { CustomTemplate, TileShape } from '../../core/model/tile.ts';
import { followPress } from '../canvas/followPress.ts';
import { segmentsPath } from '../drawing/paths.ts';
import { type DrawingSize, keptInView } from './drawingFrame.ts';
import { handleFrame } from './templates.ts';

/** px on the tile, where a normal edge has 50. */
const KEY_STEP = 0.5;
/** px in the window. Small corrections count, but not that a hand trembles during a click. */
const STILLNESS = 0.5;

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
  /** A drag starts, and until it ends, the drawing has to stay as it is. Returns a function that puts everything back. */
  readonly onHold: () => () => void;
  readonly onRelease: () => void;
}

/** The control points of the selected patterns, on the first strand of each. */
export function ControlPoints(props: ControlPointsProps) {
  const { shape, templates, selected, frame, size, onMove, onHold, onRelease } = props;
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
                label={`Control handle ${i + 1}${templates.length > 1 ? ` of pattern ${number + 1}` : ''}`}
                position={template.controlPoints[i] ?? { x: 0, y: 0 }}
                helpId={helpId}
                step={KEY_STEP * Math.hypot(frame.a, frame.b)}
                size={size}
                onMove={(to) => onMove(number, i, apply(invert(frame), to))}
                onHold={onHold}
                onRelease={onRelease}
              />
            ))}
          </g>
        );
      })}
    </>
  );
}

interface ControlPointProps extends Pick<ControlPointsProps, 'size' | 'onHold' | 'onRelease'> {
  readonly at: Point<'screen'>;
  readonly label: string;
  readonly position: Point<'edge'>;
  readonly helpId: string;
  /** px in the drawing for an arrow key. */
  readonly step: number;
  readonly onMove: (to: Point<'screen'>) => void;
}

function ControlPoint(props: ControlPointProps) {
  const { at, label, position, helpId, step, size, onMove, onHold, onRelease } = props;
  const element = useRef<SVGGElement>(null);
  useEffect(() => {
    const point = element.current;
    // Otherwise a finger scrolls the panel. The CSS property for that doesn't work for parts of an SVG.
    const keepFromScrolling = (event: TouchEvent) => event.preventDefault();
    point?.addEventListener('touchstart', keepFromScrolling, { passive: false });
    return () => point?.removeEventListener('touchstart', keepFromScrolling);
  }, []);
  const press = ({ currentTarget: point, nativeEvent, button }: ReactPointerEvent<SVGGElement>) => {
    if (button !== 0) return;
    // Otherwise the motifs above the drawing are tried out when the pointer gets there.
    point.setPointerCapture(nativeEvent.pointerId);
    /** From the pointer to the middle of the control point, which stays the same during a drag. */
    const grip = subtract(at, pointerAt(point, nativeEvent));
    const start = () => {
      const putBack = onHold();
      return {
        move: (event: PointerEvent) => onMove(keptInView(add(pointerAt(point, event), grip), size)),
        drop: onRelease,
        cancel: () => {
          putBack();
          onRelease();
        },
      };
    };
    followPress(nativeEvent, start, { stillness: STILLNESS });
  };
  const onKeyDown = (event: KeyboardEvent) => {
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
function pointerAt(point: SVGGElement, { clientX, clientY }: PointerEvent): Point<'screen'> {
  const toWindow = point.ownerSVGElement?.getScreenCTM();
  const { x, y } = new DOMPoint(clientX, clientY).matrixTransform(toWindow?.inverse());
  return { x, y };
}
