import type { HexColor } from '../../core/brand.ts';
import { changeColor } from '../../core/model/colors.ts';
import type { Design } from '../../core/model/design.ts';
import { type PaintPlace, paintStrip } from '../../core/trace/paint.ts';
import type { EditorStore } from '../store/createEditorStore.ts';
import type { StepName } from '../store/editorState.ts';
import { editorStore } from '../store/editorStore.ts';
import { type ShownStrip, stripViewOf } from './stripView.ts';

/** One undo step, or none if the strip is there already. */
export function paint({ ref }: Pick<ShownStrip, 'ref'>, place: PaintPlace): void {
  const { design, run } = editorStore.getState();
  run({ kind: 'setColors', colors: paintStrip(design.colors, stripViewOf(design).traced, ref, place) });
}

/** One undo step. Also for strips that a crop hides. */
export function unpaintAll(): void {
  editorStore.getState().run({ kind: 'setColors', colors: [] });
}

/**
 * Gives the strips of a color another one, as often as someone changes their mind. Each choice takes the place of the one
 * before, so trying a color that other strips have already doesn't mix them for good. Every choice is an undo step, unless some have
 * the same name.
 */
export class Recoloring {
  readonly #store: EditorStore;
  readonly #from: HexColor;
  /** The brush goes along if it had this color. */
  readonly #isBrush: boolean;
  /** The color that these strips have in each state of the design since then. */
  readonly #made: Map<Design['colors'], HexColor>;
  readonly #before: Design['colors'];

  constructor(store: EditorStore, from: HexColor) {
    const { design, brush } = store.getState();
    this.#store = store;
    this.#from = from;
    this.#isBrush = brush === from;
    this.#before = design.colors;
    this.#made = new Map([[design.colors, from]]);
  }

  /** The color of these strips now. null if something else has changed the colors since. */
  colorIn({ colors }: Pick<Design, 'colors'>): HexColor | null {
    return this.#made.get(colors) ?? null;
  }

  /** Returns whether other strips have this color as well. */
  choose(to: HexColor, step?: StepName): boolean {
    const { run } = this.#store.getState();
    const colors = changeColor(this.#before, this.#from, to);
    const result = run({ kind: 'setColors', colors }, undefined, step, this.#isBrush ? to : undefined);
    if (!result.ok) return false;
    this.#made.set(result.value.colors, to);
    return to !== this.#from && this.#before.some(({ color }) => color === to);
  }
}
