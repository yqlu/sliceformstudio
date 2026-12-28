import type { HexColor } from '../../core/brand.ts';
import { shownDesign } from '../store/editorState.ts';
import { editorStore } from '../store/editorStore.ts';
import type { PaperPick } from '../store/paperPick.ts';
import { sameTiles } from '../store/sameTiles.ts';
import { type StripKey, type StripView, stripKey, stripViewOf } from './stripView.ts';

const NONE: readonly StripKey[] = [];

/** The strips that are lifted in 3D. None if what was picked isn't there right now, for example until undo brings it back. */
export function liftedIn({ design, colors }: StripView, pick: PaperPick | null): readonly StripKey[] {
  if (!pick) return NONE;
  if (pick.kind === 'strip') return sameTiles(pick.of, design) ? [stripKey(pick.strip)] : NONE;
  return colors.find(({ color }) => color === pick.color)?.strips.map(({ key }) => key) ?? NONE;
}

/** Lifts it instead of what was lifted before. A second time puts it back. */
export function liftColor(color: HexColor | null): void {
  const { paperPick, setPaperPick } = editorStore.getState();
  const isLifted = paperPick?.kind === 'color' && paperPick.color === color;
  setPaperPick(isLifted ? null : { kind: 'color', color });
}

/** The same for a single strip, which stays lifted if `canLower` is false. */
export function liftStrip(key: StripKey, canLower = true): void {
  const state = editorStore.getState();
  const view = stripViewOf(shownDesign(state));
  const { paperPick, setPaperPick } = state;
  const isLifted = paperPick?.kind === 'strip' && liftedIn(view, paperPick).includes(key);
  const ref = view.strips.find((strip) => strip.key === key)?.ref;
  if (isLifted ? canLower : ref) {
    setPaperPick(isLifted || !ref ? null : { kind: 'strip', strip: ref, of: view.design });
  }
}
