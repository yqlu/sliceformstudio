import { useCallback, useState } from 'react';
import type { HexColor } from '../../core/brand.ts';
import type { EditorState, StepName } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { Recoloring } from '../tracing/painting.ts';
import type { ColorOfStrips, StripKey } from '../tracing/stripView.ts';
import { announce } from '../ui/announcements.tsx';
import { mergedMessage } from './texts.ts';

/** The picker while it is open. */
interface Picking {
  /** What gets the color. A color without strips is only the brush. */
  readonly target:
    | { readonly kind: 'brush' }
    | { readonly kind: 'strips'; readonly keys: readonly StripKey[]; readonly recoloring: Recoloring };
  /** Its button is on a card, and not the one below the list. */
  readonly isOnCard: boolean;
  /** Where it opens. */
  readonly beside: DOMRectReadOnly;
}

/** Another color for a card or for the brush. `onRecolored` hears of cards that have another one now. */
export function usePicking(onRecolored: (from: HexColor, to: HexColor) => void) {
  const design = useEditor((state) => state.design);
  const brush = useEditor((state) => state.brush);
  const [picking, setPicking] = useState<Picking | null>(null);
  const [tried, setTried] = useState<HexColor | null>(null);
  const color = picking ? colorOf(picking, { design, brush }) : null;
  const close = () => {
    setPicking(null);
    setTried(null);
  };
  // The design has changed in another way, so there is nothing to go on with.
  if (color === undefined) close();

  /** Opens it, or closes it if it is there for the same button. `card` is null for the button that isn't on one. */
  const toggle = useCallback((card: ColorOfStrips | null, button: HTMLElement): void => {
    const beside = besideColumn(button);
    const isSame = (now: Picking) =>
      now.isOnCard ? card?.color === colorOf(now, editorStore.getState()) : card === null;
    setTried(null);
    setPicking((now) => (now && isSame(now) ? null : startPicking(card, beside)));
  }, []);

  const strips = picking?.target.kind === 'strips' ? picking.target : null;
  return {
    /** null while it is closed. */
    picking: color === undefined ? null : picking,
    /** The present color of what it is for. */
    color: color ?? null,
    /** The strips that show a color which isn't chosen yet. */
    trial: strips && tried ? { strips: strips.keys, as: tried } : null,
    /** null for the brush, as nothing would show it. */
    onTry: strips && setTried,
    onPick: (next: HexColor | null, step?: StepName): void => {
      if (!strips || !next) {
        editorStore.getState().setBrush(next);
        return;
      }
      const hasOthers = strips.recoloring.choose(next, step);
      if (!color || color === next) return;
      if (hasOthers) announce(mergedMessage(color, next));
      onRecolored(color, next);
    },
    toggle,
    close,
  };
}

function startPicking(card: ColorOfStrips | null, beside: DOMRectReadOnly): Picking {
  const isForStrips = card !== null && card.color !== null && card.strips.length > 0;
  return {
    target: isForStrips
      ? {
          kind: 'strips',
          keys: card.strips.map(({ key }) => key),
          recoloring: new Recoloring(editorStore, card.color),
        }
      : { kind: 'brush' },
    isOnCard: card !== null,
    beside,
  };
}

/** null if the brush takes colors off. undefined if something else has changed the colors since the picker was opened. */
const colorOf = (
  { target }: Picking,
  { design, brush }: Pick<EditorState, 'design' | 'brush'>,
): HexColor | null | undefined =>
  target.kind === 'brush' ? brush : (target.recoloring.colorIn(design) ?? undefined);

/** The place of the column, at the height of a button in it. */
function besideColumn(button: HTMLElement): DOMRectReadOnly {
  const { top, height } = button.getBoundingClientRect();
  const { left, width } = (button.closest('section') ?? button).getBoundingClientRect();
  return new DOMRect(left, top, width, height);
}
