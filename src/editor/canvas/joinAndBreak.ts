import type { Command } from '../../core/commands/command.ts';
import { sortedBy } from '../../core/geometry/numeric.ts';
import type { Design, EdgeRef } from '../../core/model/design.ts';
import { indexDesign } from '../../core/model/designIndex.ts';
import type { EditorStore } from '../store/createEditorStore.ts';
import { NOTHING, type Selection } from '../store/mode.ts';

interface JoinOptions {
  /** Part of the same undo step. */
  readonly after?: Command;
  /** Nothing, if left out. */
  readonly select?: (joined: Design) => Selection;
}

/** The new group is in front. False if the edges can't be joined, after saying why. */
export function joinEdges(
  store: EditorStore,
  join: Extract<Command, { kind: 'joinEdges' }>,
  { after, select = () => NOTHING }: JoinOptions = {},
): boolean {
  const { run, raise } = store.getState();
  const joined = run(after ? [after, join] : join, select);
  if (joined.ok) raise(indexDesign(joined.value).tile(join.fixed.tile).group.id);
  return joined.ok;
}

/** The smaller part is in front, because that is most often the one that someone wants to have. */
export function breakEdge(store: EditorStore, edge: EdgeRef): void {
  const { design, run, raise } = store.getState();
  const { group } = indexDesign(design).tile(edge.tile);
  const others = new Set(design.groups.map(({ id }) => id).filter((id) => id !== group.id));
  const broken = run({ kind: 'breakEdge', edge }, () => NOTHING);
  if (!broken.ok) return;
  const parts = broken.value.groups.filter(({ id }) => !others.has(id));
  const [smallest] = sortedBy(parts, ({ tiles }) => tiles.length);
  if (smallest) raise(smallest.id);
}
