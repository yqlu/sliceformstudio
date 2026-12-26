import type { Design } from '../../core/model/design.ts';
import { indexDesign } from '../../core/model/designIndex.ts';
import { keepsSomething } from '../../core/optimize/offers.ts';
import { includes, pointsOn, type Relation, wishesIn, wishIn } from '../../core/optimize/relation.ts';
import type { Adjusting } from '../store/adjusting.ts';
import { tileNameIn } from '../text/names.ts';
import { pointsThatMove } from './spots.ts';

/** For each line of a relation, its tile and what it does. */
export function rolesOf(design: Design, adjusting: Adjusting, relation: Relation): readonly string[] {
  const index = indexDesign(design);
  const wish = wishIn(index, relation);
  if (!wish) return [];
  const free = pointsThatMove(design, adjusting, wishesIn(design, adjusting.relations));
  return wish.segments.map((segment, i) => {
    const name = tileNameIn(design, index.tile(segment.strand.tile).def);
    if (keepsSomething(relation.kind)) return name;
    const isFree = pointsOn(design, segment).some((point) => includes(free, point));
    if (!isFree) return `${name}, stays`;
    return i === 1 ? `${name}, follows` : `${name}, may move`;
  });
}
