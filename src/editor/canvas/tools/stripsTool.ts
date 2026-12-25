import type { EditorStore } from '../../store/createEditorStore.ts';
import { shownStrips } from '../../tracing/shownStrips.ts';
import type { ShownStrip } from '../../tracing/stripView.ts';
import { endHighlight, highlight } from '../highlights.ts';
import type { Precision } from '../precision.ts';
import type { CanvasPointer, CanvasTool } from '../tool.ts';

/** px on the screen. Zoomed out, a strip can be thinner than anyone can hit. */
const REACH: Readonly<Record<Precision, number>> = { fine: 4, coarse: 12 };

/** A click paints the strip that is there. Every drag pans, also one that begins on a strip. */
export function stripsTool(store: EditorStore): CanvasTool {
  const stripUnder = ({ at, precision, screenPx }: CanvasPointer): ShownStrip | null =>
    shownStrips()?.at(at, REACH[precision] * screenPx) ?? null;
  return {
    hover: (pointer) => {
      const strip = pointer && stripUnder(pointer);
      const { brush } = store.getState();
      if (strip) highlight({ kind: 'paint', strip: strip.key, color: brush });
      else endHighlight('paint');
      // A click does nothing to one that has this color already.
      return strip && strip.color !== brush ? 'pointer' : 'pan';
    },
    press: (from) => {
      const strip = stripUnder(from);
      return {
        click: () => {
          const { brush, pickStrip } = store.getState();
          // Whoever uses the mouse or a finger looks there now.
          pickStrip(null);
          if (strip) shownStrips()?.paint(strip, brush);
        },
      };
    },
  };
}
