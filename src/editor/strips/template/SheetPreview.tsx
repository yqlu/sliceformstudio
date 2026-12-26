import { Maximize, Minus, Plus } from 'lucide-react';
import { type KeyboardEvent, useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react';
import { useStore } from 'zustand/react';
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { StripSettings } from '../../../core/model/design.ts';
import type { StripOnSheet } from '../../../core/trace/cutTemplate.ts';
import { PX_PER_MM, toMm } from '../../../core/trace/paper.ts';
import { PAN_STEP, Viewport, ZOOM_STEP } from '../../canvas/Viewport.ts';
import type { Box } from '../../drawing/box.ts';
import { IconButton } from '../../ui/icon-button.tsx';
import { Ruler } from './Ruler.tsx';
import { SheetDrawing } from './SheetDrawing.tsx';

interface SheetPreviewProps {
  readonly strips: readonly StripOnSheet[];
  readonly settings: StripSettings;
}

/** Where the sheet is on the screen. */
interface Place {
  /** px on the screen for each px of the sheet. */
  readonly zoom: number;
  readonly left: number;
  readonly top: number;
  /** Of the part of the page that shows it. */
  readonly width: number;
  readonly height: number;
}

/**
 * The sheet with everything on it, also what doesn't fit. It pans and zooms like the canvas, and begins with all of that in
 * view. Changes to the sheet don't move the view.
 */
export function SheetPreview({ strips, settings }: SheetPreviewProps) {
  const container = useRef<HTMLElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const world = useRef<SVGGElement>(null);
  const viewport = useRef<Viewport>(null);
  // Outside of React's own state, because that would let the rulers lag behind the sheet.
  const [place] = useState(() => createStore<Place>(() => NOWHERE));
  const bounds = useEffectEvent(() => boxAroundAll(strips, settings));
  const helpId = useId();

  // Before the first paint, so that the sheet is never seen at the wrong place.
  useLayoutEffect(() => {
    if (!container.current || !layer.current || !world.current) return;
    const made: Viewport = new Viewport(
      { container: container.current, layer: layer.current, world: world.current },
      {
        mayMove,
        onView: () => {},
        onMove: ({ a, e, f }) => place.setState({ zoom: a, left: e, top: f, ...made.size }),
        bounds: () => bounds(),
        // Even the 23,000 lines of 492 strips are painted in half a frame.
        isLarge: () => false,
      },
    );
    viewport.current = made;
    made.fit();
    return () => made.destroy();
  }, [place]);

  const onKeyDown = (event: KeyboardEvent) => {
    const move = event.ctrlKey || event.metaKey || event.altKey ? undefined : KEYS[event.key];
    if (!move || !viewport.current) return;
    event.preventDefault();
    move(viewport.current);
  };
  return (
    // In high contrast too, the paper is white and lines have the colors that the cutter gets.
    <div className="relative grid h-[30dvh] grid-cols-[2rem_1fr] grid-rows-[1.25rem_1fr] overflow-hidden rounded-control border border-line bg-table [forced-color-adjust:none] column:h-[40dvh]">
      <span aria-hidden className="border-line border-r border-b text-center text-ink-muted text-small">
        mm
      </span>
      <Rulers place={place} settings={settings} />
      <section
        ref={container}
        aria-label="Preview of the sheet"
        aria-describedby={helpId}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the arrow keys move what is in it
        tabIndex={0}
        onKeyDown={onKeyDown}
        className="relative col-start-2 row-start-2 cursor-grab touch-none overflow-hidden bg-desk -outline-offset-2 active:cursor-grabbing"
      >
        <div ref={layer} className="pointer-events-none absolute inset-0 origin-top-left">
          <svg aria-hidden className="absolute size-full overflow-visible fill-none">
            <g ref={world}>
              <SheetDrawing strips={strips} settings={settings} />
            </g>
          </svg>
        </div>
        <p id={helpId} className="sr-only">
          The arrow keys move the sheet, plus and minus zoom, and 0 shows all of it.
        </p>
      </section>
      {/* On the right, because strips begin on the left. */}
      <fieldset
        aria-label="Zoom"
        className="absolute right-2 bottom-2 flex rounded-control border border-line bg-popup [forced-color-adjust:auto]"
      >
        <IconButton
          icon={Minus}
          label="Zoom out"
          side="top"
          onClick={() => viewport.current?.zoomBy(1 / ZOOM_STEP)}
        />
        <IconButton
          icon={Plus}
          label="Zoom in"
          side="top"
          onClick={() => viewport.current?.zoomBy(ZOOM_STEP)}
        />
        <IconButton icon={Maximize} label="Zoom to fit" side="top" onClick={() => viewport.current?.fit()} />
      </fieldset>
    </div>
  );
}

function Rulers({ place, settings }: { readonly place: StoreApi<Place>; readonly settings: StripSettings }) {
  const { zoom, left, top, width, height } = useStore(place);
  const pxPerMm = zoom * PX_PER_MM;
  return (
    <>
      <Ruler side="top" zero={left} length={width} sheet={toMm(settings.printWidth)} pxPerMm={pxPerMm} />
      <Ruler side="left" zero={top} length={height} sheet={toMm(settings.printHeight)} pxPerMm={pxPerMm} />
    </>
  );
}

const NOWHERE: Place = { zoom: 0, left: 0, top: 0, width: 0, height: 0 };

/** The same keys as on the canvas. */
const KEYS: Readonly<Record<string, (viewport: Viewport) => void>> = {
  ArrowLeft: (viewport) => viewport.panBy(PAN_STEP, 0),
  ArrowRight: (viewport) => viewport.panBy(-PAN_STEP, 0),
  ArrowUp: (viewport) => viewport.panBy(0, PAN_STEP),
  ArrowDown: (viewport) => viewport.panBy(0, -PAN_STEP),
  '+': (viewport) => viewport.zoomBy(ZOOM_STEP),
  '=': (viewport) => viewport.zoomBy(ZOOM_STEP),
  '-': (viewport) => viewport.zoomBy(1 / ZOOM_STEP),
  '0': (viewport) => viewport.fit(),
};

/** The wheel, fingers and the left mouse button. With Ctrl, that opens a menu on a Mac. */
const mayMove = (event: Event): boolean =>
  event instanceof WheelEvent || !(event instanceof MouseEvent) || (event.button === 0 && !event.ctrlKey);

const boxAroundAll = (strips: readonly StripOnSheet[], { printWidth, printHeight }: StripSettings): Box => ({
  left: 0,
  top: 0,
  right: Math.max(printWidth, ...strips.map(({ right }) => right)),
  bottom: Math.max(printHeight, ...strips.map(({ bottom }) => bottom)),
});
