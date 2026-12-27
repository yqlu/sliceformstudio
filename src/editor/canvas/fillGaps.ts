import { fill, gapsLike } from '../../core/gap/filler.ts';
import type { Gap } from '../../core/gap/gaps.ts';
import { indexDesign } from '../../core/model/designIndex.ts';
import type { EditorStore } from '../store/createEditorStore.ts';

/** Fills a gap, or all of its group that the same tile fills, in one step. The tile is selected in the palette then. */
export function fillGaps(store: EditorStore, gap: Gap, which: 'this' | 'alike', newId: () => string): number {
  const { design, run, raise } = store.getState();
  const index = indexDesign(design);
  const others = which === 'alike' ? gapsLike(index, gap).filter((other) => other !== gap) : [];
  const { def, commands } = fill(index, [gap, ...others], newId);
  raise(gap.group);
  return run(commands, () => ({ kind: 'tileDef', def: def.id })).ok ? 1 + others.length : 0;
}
