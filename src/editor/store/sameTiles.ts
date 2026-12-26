import type { Design } from '../../core/model/design.ts';

/** Whether only paint and the look of strips are different, if anything is. That can't be seen on tiles. */
// A command only replaces the parts that it changes, and undo brings the old ones back.
export const sameTiles = (a: Design, b: Design): boolean =>
  a.palette === b.palette && sameGroups(a.groups, b.groups) && a.links === b.links;

function sameGroups(a: Design['groups'], b: Design['groups']): boolean {
  if (a === b) return true;
  const inB = new Set(b);
  return a.length === b.length && a.every((group) => inB.has(group));
}
