import type { PaintPlace } from '../../core/trace/paint.ts';
import { paintStrip } from '../../core/trace/paint.ts';
import { editorStore } from '../store/editorStore.ts';
import { type ShownStrip, stripViewOf } from './stripView.ts';

/** One undo step, or none if the strip is there already. */
export function paint({ ref }: ShownStrip, place: PaintPlace): void {
  const { design, run } = editorStore.getState();
  run({ kind: 'setColors', colors: paintStrip(design.colors, stripViewOf(design).traced, ref, place) });
}
