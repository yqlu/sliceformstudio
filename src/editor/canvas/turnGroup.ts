import type { GroupId } from '../../core/brand.ts';
import { type Affine, apply, compose, type Point, rotation, translation } from '../../core/geometry/space.ts';
import type { DesignIndex } from '../../core/model/designIndex.ts';
import { shapeVertices } from '../../core/model/shape.ts';
import { boxAround } from '../drawing/box.ts';

export interface Turning {
  /** The middle of the box around the group, in its own directions, so it stays the same however often it is turned. */
  readonly pivot: Point<'canvas'>;
  /** Where the group is after turning by an angle in radians, clockwise. */
  readonly by: (angle: number) => Affine<'group', 'canvas'>;
}

export function turnGroup(index: DesignIndex, id: GroupId): Turning {
  const { toCanvas } = index.group(id);
  const corners = index
    .tiles(id)
    .flatMap(({ def, toGroup }) => shapeVertices(def.shape).map((corner) => apply(toGroup, corner)));
  const { left, right, top, bottom } = boxAround(corners) ?? { left: 0, right: 0, top: 0, bottom: 0 };
  const pivot = apply(toCanvas, { x: (left + right) / 2, y: (top + bottom) / 2 });
  const toPivot = translation<'canvas'>(-pivot.x, -pivot.y);
  const back = translation<'canvas'>(pivot.x, pivot.y);
  return {
    pivot,
    by: (angle) => compose(back, compose(rotation<'canvas'>(angle), compose(toPivot, toCanvas))),
  };
}
