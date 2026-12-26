import { useStore } from 'zustand/react';
import { createStore } from 'zustand/vanilla';
import { defined, type GroupId } from '../../../core/brand.ts';
import { hasArea, isSamePicked, type Picked } from '../../../core/crop/pick.ts';
import type { Design, Group } from '../../../core/model/design.ts';
import type { EditorStore } from '../../store/createEditorStore.ts';
import type { Draft } from '../../store/editorState.ts';

/** What was picked before there was enough for a crop, one state after the other. */
interface Beginning {
  readonly states: readonly Picked[];
  readonly now: number;
}
const NOTHING_YET: Beginning = { states: [[]], now: 0 };

/**
 * By the group as it is in one state of the design. So undo brings back the points that a crop was made of, and leaves them
 * when it brings back the crop that they are left of.
 */
const beginnings = new WeakMap<Group, Beginning>();
const changes = createStore(() => ({ count: 0 }));

const beginningOf = (group: Group): Beginning => beginnings.get(group) ?? NOTHING_YET;
function setBeginning(group: Group, beginning: Beginning): void {
  beginnings.set(group, beginning);
  changes.setState(({ count }) => ({ count: count + 1 }));
}

/** The corners of the crop, or what was picked so far for one. */
export function pickedOf(group: Group): Picked {
  const { states, now } = beginningOf(group);
  return group.crop?.corners ?? defined(states[now], 'state');
}

/** Renders again when the first points change, which aren't part of the design. */
export function usePicked(group: Group): Picked {
  useStore(changes, ({ count }) => count);
  return pickedOf(group);
}

const groupIn = (design: Design, id: GroupId): Group | undefined =>
  design.groups.find((group) => group.id === id);

/** Makes this the crop of a group, and turns it on. Without an area, it is only the beginning of one. False if nothing changes. */
export function pick(store: EditorStore, id: GroupId, next: Picked): void {
  const { design, run } = store.getState();
  const group = groupIn(design, id);
  if (!group) return;
  if (hasArea(next)) {
    if (group.crop?.isOn && isSamePicked(group.crop.corners, next)) return;
    run({ kind: 'setCrop', group: id, crop: { corners: next, isOn: true } });
  } else if (group.crop) {
    const uncropped = run({ kind: 'setCrop', group: id, crop: null });
    const now = uncropped.ok && groupIn(uncropped.value, id);
    if (now) setBeginning(now, { states: [next], now: 0 });
  } else {
    const { states, now } = beginningOf(group);
    setBeginning(group, { states: [...states.slice(0, now + 1), next], now: now + 1 });
  }
}

/** Lets undo and redo go through the first points before they go through the design. null if there are none to go to. */
export function draftOf(group: Group): Draft | null {
  const { states, now } = beginningOf(group);
  const goTo = (state: number) => () => setBeginning(group, { states, now: state });
  if (group.crop || states.length === 1) return null;
  return {
    commands: [],
    unsaved: null,
    undo: now > 0 ? goTo(now - 1) : null,
    redo: now < states.length - 1 ? goTo(now + 1) : null,
    apply: () => true,
  };
}
