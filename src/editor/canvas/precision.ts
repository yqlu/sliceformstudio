/** A finger is coarse: it covers what it points at, and it can't hover. */
export type Precision = 'fine' | 'coarse';

export const precisionOf = ({ pointerType }: PointerEvent): Precision =>
  pointerType === 'touch' ? 'coarse' : 'fine';

/** px in the window that a press may move and still be a click. */
const CLICK_DISTANCE: Readonly<Record<Precision, number>> = { fine: 4, coarse: 10 };

export const isSamePlace = (
  from: PointerEvent,
  to: PointerEvent,
  distance = CLICK_DISTANCE[precisionOf(to)],
): boolean => Math.hypot(to.clientX - from.clientX, to.clientY - from.clientY) <= distance;
