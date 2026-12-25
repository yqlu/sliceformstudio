import type { GroupId } from '../../core/brand.ts';
import { apply, type Point } from '../../core/geometry/space.ts';
import type { StripView } from './stripView.ts';

/** The places in a group where two strips are on the same level. */
export const conflictsIn = ({ traced }: StripView, id: GroupId): readonly Point<'group'>[] =>
  traced.find(({ group }) => group === id)?.conflicts ?? [];

/** The same in all groups. */
export const allConflicts = (view: StripView): readonly Point<'canvas'>[] =>
  view.design.groups.flatMap(({ id, toCanvas }) => conflictsIn(view, id).map((at) => apply(toCanvas, at)));
