import { type MouseEvent, type PointerEvent, useRef, useState } from 'react';
import type { EdgeIndex } from '../../core/brand.ts';
import { apply, invert } from '../../core/geometry/space.ts';
import type { TileDef } from '../../core/model/tile.ts';
import { addToCanvas } from '../actions/tiles.ts';
import { followPress } from '../canvas/followPress.ts';
import { joinEdges } from '../canvas/joinAndBreak.ts';
import { joinCommand } from '../canvas/joinable.ts';
import { precisionOf } from '../canvas/precision.ts';
import { edgeAt, reachAt } from '../canvas/targets.ts';
import { currentViewport } from '../canvas/Viewport.ts';
import { turnOf } from '../drawing/turn.ts';
import { selectionOf } from '../store/editorState.ts';
import { editorStore } from '../store/editorStore.ts';
import { NOTHING } from '../store/mode.ts';
import { dragFromCard } from './dragFromCard.ts';

interface CardPress {
  /** null if it was beside the edges, which means the tile itself. */
  readonly edge: EdgeIndex | null;
  isDrag: boolean;
}

/** Clicks and drags on a card. They are about an edge if the pointer is on one in the drawing. */
export function useCardPointer(def: TileDef) {
  const drawing = useRef<SVGSVGElement>(null);
  const press = useRef<CardPress>({ edge: null, isDrag: false });
  const [hovered, setHovered] = useState<EdgeIndex | null>(null);

  const edgeUnder = ({ nativeEvent: event }: PointerEvent): EdgeIndex | null => {
    const toWindow = drawing.current?.getScreenCTM();
    if (!toWindow) return null;
    const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(toWindow.inverse());
    return edgeAt(def.shape, apply(invert(turnOf(def)), { x, y }), reachAt(toWindow.a, precisionOf(event)));
  };

  const onPointerDown = (event: PointerEvent) => {
    const viewport = currentViewport();
    if (event.button !== 0 || !viewport) return;
    const pressed: CardPress = { edge: edgeUnder(event), isDrag: false };
    press.current = pressed;
    followPress(event.nativeEvent, () => {
      pressed.isDrag = true;
      return dragFromCard(def, pressed.edge, viewport);
    });
  };
  const onClick = ({ detail }: MouseEvent) => {
    // The space bar clicks too, but not in a place.
    if (detail === 0) clickCard(def, null);
    else if (!press.current.isDrag) clickCard(def, press.current.edge);
  };
  const onDoubleClick = () => {
    if (press.current.edge === null) addToCanvas(def.id);
  };
  return {
    drawing,
    hovered,
    handlers: {
      onPointerDown,
      onPointerMove: (event: PointerEvent) => setHovered(edgeUnder(event)),
      onPointerLeave: () => setHovered(null),
      onClick,
      onDoubleClick,
    },
  };
}

function clickCard({ id: def }: TileDef, edge: EdgeIndex | null): void {
  const { select, ...state } = editorStore.getState();
  const selection = selectionOf(state);
  if (edge === null) {
    select({ kind: 'tileDef', def });
  } else if (selection.kind === 'edge') {
    joinEdges(editorStore, joinCommand(selection.edge, { def, edge }, state.switches));
  } else if (selection.kind === 'paletteEdge' && selection.def === def && selection.edge === edge) {
    select(NOTHING);
  } else {
    select({ kind: 'paletteEdge', def, edge });
  }
}
