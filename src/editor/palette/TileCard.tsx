import { Pencil } from 'lucide-react';
import {
  type KeyboardEvent,
  type MouseEvent,
  memo,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { EdgeIndex } from '../../core/brand.ts';
import { apply, invert } from '../../core/geometry/space.ts';
import type { TileDef } from '../../core/model/tile.ts';
import { addToCanvas } from '../actions/tiles.ts';
import { followPress } from '../canvas/followPress.ts';
import { precisionOf } from '../canvas/PointerInput.ts';
import { edgeAt, reachAt } from '../canvas/targets.ts';
import { currentViewport } from '../canvas/Viewport.ts';
import { type EdgeMark, TileDrawing } from '../drawing/TileDrawing.tsx';
import { turnOf } from '../drawing/turn.ts';
import { selectionOf } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { MOTIF_NAMES, tileName } from '../text/names.ts';
import { IconButton } from '../ui/icon-button.tsx';
import { clickCard, fittingEdges } from './clickCard.ts';
import { dragFromCard } from './dragFromCard.ts';

/** px */
const DRAWING_SIZE = 104;

/** The element that explains to screen readers what can be done with a card. */
export const CARD_HELP = 'card-help';

interface TileCardProps {
  readonly def: TileDef;
  /** One of its copies on the canvas. */
  readonly isCopyClicked: boolean;
  readonly isCopyUnderPointer: boolean;
}

/**
 * A tile definition in the palette. The edges in its drawing can be clicked and dragged, and everything around them stands
 * for the tile itself.
 */
export const TileCard = memo(function TileCard({ def, isCopyClicked, isCopyUnderPointer }: TileCardProps) {
  const card = useRef<HTMLLIElement>(null);
  const drawing = useRef<SVGSVGElement>(null);
  /** Where the last press was, and whether it became a drag. */
  const press = useRef<{ readonly edge: EdgeIndex | null; isDrag: boolean }>({ edge: null, isDrag: false });
  const [hovered, setHovered] = useState<EdgeIndex | null>(null);
  const isEdited = useEditor(({ panel }) => panel?.kind === 'motif' && panel.def === def.id);
  const selection = useEditor(selectionOf);
  const isSelected = selection.kind === 'tileDef' && selection.def === def.id;
  const picked = selection.kind === 'paletteEdge' && selection.def === def.id ? selection.edge : null;
  const fitting = useEditor(useShallow((state) => fittingEdges(state, def)));
  const name = tileName(def.shape);

  useEffect(() => {
    if (isSelected || isCopyClicked) card.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [isSelected, isCopyClicked]);

  const onPointerDown = ({ button, nativeEvent }: PointerEvent) => {
    const viewport = currentViewport();
    if (button !== 0 || !viewport) return;
    const pressed = { edge: edgeUnder(nativeEvent, drawing.current, def), isDrag: false };
    press.current = pressed;
    followPress(nativeEvent, () => {
      pressed.isDrag = true;
      return dragFromCard(def, pressed.edge, viewport);
    });
  };
  const onClick = ({ detail }: MouseEvent) => {
    // The space bar clicks too, but not in a place.
    if (detail === 0) clickCard(def, null);
    else if (!press.current.isDrag) clickCard(def, press.current.edge);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    addToCanvas(def.id);
  };

  const marks = new Map<EdgeIndex, EdgeMark['look']>(fitting.map((edge) => [edge, 'joinable']));
  if (hovered !== null) marks.set(hovered, marks.has(hovered) ? 'picked' : 'hover');
  if (picked !== null) marks.set(picked, 'picked');
  return (
    <li ref={card} className="relative shrink-0 border-line border-r column:border-r-0 column:border-b">
      {(isCopyClicked || isCopyUnderPointer) && (
        <span className="absolute inset-x-0 top-0 h-1 bg-accent column:inset-y-0 column:right-auto column:h-auto column:w-1" />
      )}
      <button
        type="button"
        aria-pressed={isSelected}
        aria-label={`${name}, ${MOTIF_NAMES[def.motif.kind]}`}
        aria-describedby={CARD_HELP}
        onPointerDown={onPointerDown}
        onPointerMove={({ nativeEvent }) => setHovered(edgeUnder(nativeEvent, drawing.current, def))}
        onPointerLeave={() => setHovered(null)}
        onClick={onClick}
        onDoubleClick={() => press.current.edge === null && addToCanvas(def.id)}
        onKeyDown={onKeyDown}
        className="flex h-full w-full touch-pan-x flex-col items-center gap-2 p-3 -outline-offset-2 transition-colors hover:bg-hover column:touch-pan-y aria-pressed:bg-accent-soft"
      >
        <span className="flex size-tile-drawing items-center justify-center column:h-auto column:min-h-14">
          <TileDrawing
            ref={drawing}
            def={def}
            size={DRAWING_SIZE}
            marks={[...marks].map(([edge, look]) => ({ edge, look }))}
          />
        </span>
        <span className="w-full text-left leading-tight">
          <span className="block font-medium">{name}</span>
          <span className="block text-ink-muted text-small">{MOTIF_NAMES[def.motif.kind]}</span>
        </span>
      </button>
      <div className="absolute right-1.5 bottom-1.5">
        <IconButton
          icon={Pencil}
          label="Edit motif"
          side="right"
          aria-expanded={isEdited}
          onClick={() => editorStore.getState().showPanel({ kind: 'motif', def: def.id })}
        />
      </div>
    </li>
  );
});

/** Which edge in a drawing the pointer is on, or null. A finger can't hover, but it can press. */
function edgeUnder(
  event: globalThis.PointerEvent,
  drawing: SVGSVGElement | null,
  def: TileDef,
): EdgeIndex | null {
  const toWindow = drawing?.getScreenCTM();
  if (!toWindow) return null;
  const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(toWindow.inverse());
  return edgeAt(def.shape, apply(invert(turnOf(def)), { x, y }), reachAt(toWindow.a, precisionOf(event)));
}
