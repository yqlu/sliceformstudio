import type { EditorStore } from '../../store/createEditorStore.ts';
import { shownStrips } from '../../strips/shownStrips.ts';
import type { ShownStrip } from '../../strips/stripView.ts';
import { highlight } from '../highlights.ts';
import type { Precision } from '../precision.ts';
import type { CanvasPointer, CanvasTool } from '../tool.ts';

/** px on the screen. Zoomed out, a strip can be thinner than anyone can hit. */
const REACH: Readonly<Record<Precision, number>> = { fine: 4, coarse: 12 };

/** A click paints the strip that is there. Every drag pans, also one that begins on a strip. */
export function stripsTool(store: EditorStore): CanvasTool {
  /** null if a click would change nothing. */
  const paintable = ({ at, precision, screenPx }: CanvasPointer): ShownStrip | null => {
    const strip = shownStrips()?.at(at, REACH[precision] * screenPx) ?? null;
    return strip?.color === store.getState().brush ? null : strip;
  };
  return {
    hover: (pointer) => {
      const strip = pointer && paintable(pointer);
      highlight(strip && { kind: 'paint', strip: strip.key, color: store.getState().brush });
      return strip ? 'pointer' : 'pan';
    },
    press: (from) => {
      const strip = paintable(from);
      return strip ? { click: () => shownStrips()?.paint(strip, store.getState().brush) } : {};
    },
  };
}
