import type { GroupId } from '../../core/brand.ts';
import { freeEdges, sameEdge } from '../../core/commands/edges.ts';
import { sortedBy } from '../../core/geometry/numeric.ts';
import { placeLine } from '../../core/geometry/segment.ts';
import { distance, midpoint } from '../../core/geometry/vector.ts';
import type { EdgeRef } from '../../core/model/design.ts';
import { type DesignIndex, edgeInGroup, indexDesign } from '../../core/model/designIndex.ts';
import { joinEdges } from '../canvas/joinAndBreak.ts';
import { joinableEdges } from '../canvas/joinable.ts';
import { currentViewport } from '../canvas/Viewport.ts';
import { boxAround } from '../drawing/box.ts';
import { selectionOf } from '../store/editorState.ts';
import { editorStore } from '../store/editorStore.ts';
import type { Action } from './action.ts';

// Joining with the keyboard: select a group, pick one of its free edges, go to one that it fits, and press Enter.

type Step = 1 | -1;

const selectGroup: Action = {
  label: 'Select the next group',
  keys: ['g'],
  onlyOnCanvas: true,
  isEnabled: ({ design }) => design.groups.length > 0,
  run: () => {
    const { design, select, raise, ...state } = editorStore.getState();
    const selection = selectionOf(state);
    const next = neighbour(
      design.groups,
      ({ id }) => selection.kind === 'group' && id === selection.group,
      1,
    );
    if (!next) return;
    // The one after that is the first in the list again, so everything gets its turn.
    raise(next.id);
    select({ kind: 'group', group: next.id });
  },
};

const pickEdge = (label: string, keys: string, step: Step): Action => ({
  label,
  keys: [keys],
  onlyOnCanvas: true,
  isEnabled: ({ design }) => design.groups.length > 0,
  run: () => {
    const { design, select, ...state } = editorStore.getState();
    const selection = selectionOf(state);
    const index = indexDesign(design);
    const picked = selection.kind === 'edge' ? selection.edge : null;
    let group: GroupId | undefined = design.groups[0]?.id;
    if (selection.kind === 'group') group = selection.group;
    if (picked) group = index.tile(picked.tile).group.id;
    if (!group) return;
    const edges = freeEdges(index, index.tiles(group)).map(({ ref }) => ref);
    const edge = neighbour(edges, (other) => picked !== null && sameEdge(other, picked), step);
    if (!edge) return;
    select({ kind: 'edge', edge });
    show(index, edge);
  },
});

/** The nearest one comes first. */
const goToEdge = (direction: string, step: Step): Action => ({
  label: `Go to the ${step === 1 ? 'next' : 'previous'} edge that fits`,
  keys: [`arrow${direction}`],
  onlyOnCanvas: true,
  isEnabled: (state) => selectionOf(state).kind === 'edge',
  run: () => {
    const { design, switches, select, ...state } = editorStore.getState();
    const selection = selectionOf(state);
    if (selection.kind !== 'edge') return;
    const { edge, onto } = selection;
    const index = indexDesign(design);
    const middleOf = (ref: EdgeRef) => midpoint(edgeOnCanvas(index, ref));
    const fitting = joinableEdges(index, edge, switches.planar).flatMap(({ edges }) => edges);
    const byDistance = sortedBy(fitting, ({ ref }) => distance(middleOf(ref), middleOf(edge)));
    const next = neighbour(byDistance, ({ ref }) => onto !== undefined && sameEdge(ref, onto), step)?.ref;
    if (!next) return;
    select({ kind: 'edge', edge, onto: next });
    show(index, next);
  },
});

const joinPicked: Action = {
  label: 'Join the two edges',
  keys: ['enter'],
  onlyOnCanvas: true,
  isEnabled: ({ mode: { selection } }) => selection.kind === 'edge' && selection.onto !== undefined,
  run: () => {
    const { design, switches, ...state } = editorStore.getState();
    const selection = selectionOf(state);
    if (selection.kind !== 'edge' || !selection.onto) return;
    const { edge: moving, onto: fixed } = selection;
    // The next edge can be picked right away.
    const { group } = indexDesign(design).tile(fixed.tile);
    const join = { kind: 'joinEdges', fixed, moving, planar: switches.planar } as const;
    joinEdges(editorStore, join, { select: () => ({ kind: 'group', group: group.id }) });
  },
};

export const JOINING: readonly Action[] = [
  selectGroup,
  pickEdge('Pick the next edge of the group', 'e', 1),
  pickEdge('Pick the previous edge of the group', 'shift+e', -1),
  goToEdge('right', 1),
  goToEdge('down', 1),
  goToEdge('left', -1),
  goToEdge('up', -1),
  joinPicked,
];

/** The next one in a circle, or the first one if none of them is the current one. */
function neighbour<T>(list: readonly T[], isCurrent: (item: T) => boolean, step: Step): T | undefined {
  const at = list.findIndex(isCurrent);
  return at < 0 ? list[0] : list[(at + step + list.length) % list.length];
}

const edgeOnCanvas = (index: DesignIndex, edge: EdgeRef) =>
  placeLine(index.tile(edge.tile).group.toCanvas, edgeInGroup(index, edge));

function show(index: DesignIndex, edge: EdgeRef): void {
  const box = boxAround(edgeOnCanvas(index, edge));
  if (box) currentViewport()?.reveal(box);
}
