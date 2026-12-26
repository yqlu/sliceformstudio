import { type DesignIndex, indexDesign } from '../../core/model/designIndex.ts';
import { isDrawn } from '../../core/model/tile.ts';
import type { SegmentRef } from '../../core/optimize/constraint.ts';
import { type LineEnd, linesOf, type StrandPart } from '../../core/optimize/lines.ts';
import { lineIn, type PickedLine, pickedIn } from '../../core/optimize/relation.ts';
import type { EditorStore } from '../store/createEditorStore.ts';
import { linePickOf } from '../store/editorState.ts';
import type { LinePick } from '../store/mode.ts';

/**
 * The first one stays, and the second one follows. One that is picked already is let go, and a third one takes the place of
 * the second.
 */
export function pickLine(store: EditorStore, segment: SegmentRef, at: LinePick['at'] = null): void {
  const { design, pickLines, ...state } = store.getState();
  const { picked } = linePickOf(state);
  const index = indexDesign(design);
  const line = pickedIn(index, segment);
  if (!line) return;
  const others = picked.filter((other) => !isSameLine(index, other, segment));
  const isNew = others.length === picked.length;
  pickLines({ picked: isNew ? [...others.slice(0, 1), line] : others, open: null, at });
}

/** Whether both are on the same straight piece of a strand. One of them can be shorter. */
function isSameLine(index: DesignIndex, line: PickedLine, segment: SegmentRef): boolean {
  const now = lineIn(index, line);
  if (!now || now.strand.tile !== segment.strand.tile || now.strand.strand !== segment.strand.strand)
    return false;
  const { def } = index.tile(segment.strand.tile);
  if (!isDrawn(def)) return false;
  const wholeOf = ({ strand: { strand }, from, to }: SegmentRef): StrandPart | undefined =>
    linesOf(def).find((whole) => whole.strand === strand && whole.from <= from && to <= whole.to);
  return wholeOf(now)?.from === wholeOf(segment)?.from;
}

/** Lets a picked line begin or end somewhere else. */
export function setPickedEnd(store: EditorStore, at: number, end: LineEnd, stop: number): void {
  const { design, pickLines, ...state } = store.getState();
  const index = indexDesign(design);
  const picked = linePickOf(state).picked.map((line, i) => {
    const segment = i === at ? lineIn(index, line) : null;
    return (segment && pickedIn(index, { ...segment, [end]: stop })) ?? line;
  });
  pickLines({ picked });
}
