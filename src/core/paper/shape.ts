import { BORDER } from '../tolerances.ts';
import type { PaperStrip, Place } from './paperStrips.ts';

/** Slits are a bit wider than what has to go in. */
const ROOM = 1.05;

export const at = <T>(all: ArrayLike<T>, i: number): T => all[i] as T;

/** How far strips are lifted out of the others, which are `across` px wide: so far that there is room between them. */
export const liftFor = (height: number, across: number): number => height * 1.5 + 0.02 * across;

/** The parts of a strip that are in one piece on the canvas */
export function runsOf(strip: PaperStrip): readonly PaperStrip[] {
  const starts = strip.nodes.flatMap(({ jumps }, i) => (i === 0 || jumps ? [i] : []));
  return starts.length < 2
    ? [strip]
    : starts.map((start, i) => ({
        ...strip,
        tips: { start: i === 0 && strip.tips.start, end: i === starts.length - 1 && strip.tips.end },
        nodes: strip.nodes.slice(start, starts[i + 1]),
      }));
}

/**
 * A laser cuts all slits equally wide. So they are as wide as the flattest crossing of the design needs, and at steeper ones
 * there is a gap beside the other strip.
 *
 * Both strips are as thick as each other. So at an angle, a slit has to be wide enough for the thickness of the other strip and
 * for how far that moves sideways on its way through this one. That is once the thickness at a right angle.
 */
export function slitFor(strips: readonly PaperStrip[], thickness: number): number {
  let [widest, closest] = [1, Number.POSITIVE_INFINITY];
  for (const { nodes, closed } of strips.flatMap(runsOf)) {
    let [first, last] = [Number.NaN, Number.NaN];
    let along = 0;
    nodes.forEach((node, i) => {
      const [before, after] = [
        nodes[i - 1] ?? (closed ? nodes.at(-1) : undefined),
        nodes[i + 1] ?? (closed ? nodes[0] : undefined),
      ];
      if (i > 0 && before) along += Math.hypot(node.x - before.x, node.y - before.y);
      if (!node.cut) return;
      if (along - last < closest) closest = along - last;
      if (Number.isNaN(first)) first = along;
      last = along;
      for (const beside of [before, after]) {
        const length = beside ? Math.hypot(beside.x - node.x, beside.y - node.y) : 0;
        if (!beside || length === 0) continue;
        const [x, y] = [(beside.x - node.x) / length, (beside.y - node.y) / length];
        for (const other of node.cut.across) {
          widest = Math.max(
            widest,
            (1 + Math.abs(x * other.x + y * other.y)) /
              Math.max(BORDER.parallel, Math.abs(x * other.y - y * other.x)),
          );
        }
      }
    });
    // In a loop, the first one also comes after the last one.
    const [begin, end] = [nodes[0], nodes.at(-1)];
    if (!closed || !begin || !end || Number.isNaN(first)) continue;
    closest = Math.min(closest, along + Math.hypot(begin.x - end.x, begin.y - end.y) - last + first);
  }
  // Where strips are almost parallel, that would cut the paper in two between one slit and the next.
  return Math.min(widest * thickness * ROOM, closest / 3);
}

interface Upright extends Place {
  readonly cut: PaperStrip['nodes'][number]['cut'];
}

/** With y up. A closed strip starts in the middle of its longest part, so that nothing special is at its seam. */
export function inSpace({ nodes, closed }: PaperStrip): readonly Upright[] {
  const all = nodes.map(({ x, y, cut }) => ({ x, y: -y, cut }));
  if (!closed || all.length < 3) return all;
  const lengths = all.map((node, i) => {
    const next = at(all, (i + 1) % all.length);
    return Math.hypot(next.x - node.x, next.y - node.y);
  });
  const longest = lengths.indexOf(Math.max(...lengths));
  const [from, to] = [at(all, longest), at(all, (longest + 1) % all.length)];
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, cut: null };
  return [middle, ...all.slice(longest + 1), ...all.slice(0, longest + 1), middle];
}

/** Where both sides of a bend meet, 1 px away from the middle. Very sharp ones are cut off. */
export function mitered(nx: number, ny: number, mx: number, my: number): readonly [number, number] {
  const both = 1 + nx * mx + ny * my;
  if (both < 0.3) return [nx, ny];
  return [(nx + mx) / both, (ny + my) / both];
}
