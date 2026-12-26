import type { Side } from './gaps.ts';

/**
 * Who is on top where strips lie on each other without crossing there. An end that comes out from under its last crossing lies
 * under everything, and one that is on top there lies on top of everything. In the same layer, the later strip is on top. So
 * nothing can lie on something that lies on it.
 */
export const LAYER = { endUnder: 0, held: 1, endOver: 2 } as const;
export type Layer = (typeof LAYER)[keyof typeof LAYER];

/** Whether a strip goes under another one at the end of a side. */
export function isUnder(side: Side): boolean {
  const under = side.to.crossing?.under;
  return under !== undefined && (side === under || side.onward === under.twin);
}

/** The layer of each side of a strip in its direction. It only changes where the strip goes under another one. */
export function layersOf(sides: readonly Side[]): ReadonlyMap<Side, Layer> {
  const pieces: Side[][] = [];
  sides.forEach((side, i) => {
    const before = sides[i - 1];
    if (before?.onward === side && !isUnder(before)) pieces.at(-1)?.push(side);
    else pieces.push([side]);
  });
  return new Map(pieces.flatMap((piece) => piece.map((side) => [side, layerOf(piece)] as const)));
}

function layerOf(piece: readonly Side[]): Layer {
  const outwards = [...piece, ...piece.map(({ twin }) => twin)];
  if (outwards.every(({ onward }) => onward)) return LAYER.held;
  const crossed = outwards.filter(({ onward, to }) => onward && to.crossing);
  if (crossed.length === 0) return LAYER.held;
  return crossed.every(isUnder) ? LAYER.endUnder : LAYER.endOver;
}
