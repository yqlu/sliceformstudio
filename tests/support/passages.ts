import { defined } from '../../src/core/brand.ts';
import { apply, compose, invert, type Point } from '../../src/core/geometry/space.ts';
import type { Design } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import type { TracedGroup } from '../../src/core/trace/strip.ts';

/** A strip where it crosses another one. */
export interface Passage {
  /** Position in the group's list. */
  readonly strip: number;
  readonly at: Point<'group'>;
  readonly over: boolean;
  readonly under: boolean;
}

/**
 * Walks along every strip and takes turns between over and under. A loop with an odd number of crossings comes back
 * to its first one on the other level.
 */
export function passagesOf(design: Design, { group, strips, strands }: TracedGroup): readonly Passage[] {
  const index = indexDesign(design);
  const toFirst = invert(index.group(group).toCanvas);
  return strips.flatMap(({ path, closed, startsOver }, strip) => {
    const steps = path.map(({ strand: { tile, strand: number }, reversed }) => {
      const strand = defined(strands.get(tile)?.[number], 'strand');
      const [entry, exit] = reversed ? [strand.end, strand.start] : [strand.start, strand.end];
      const inside = strand.crossings.map((crossing) => crossing.point);
      return { tile, entry, exit, inside: reversed ? inside.toReversed() : inside };
    });
    const points = steps.flatMap(({ tile, entry, exit, inside }, i) => {
      const before = i > 0 || closed ? steps.at(i - 1) : undefined;
      const bounced = before?.tile === tile && before.exit.edge === entry.edge;
      const isLastEnd = !closed && i === steps.length - 1;
      return [
        ...((entry.crosses || before?.exit.crosses) && !bounced ? [entry.point] : []),
        ...inside,
        ...(exit.crosses && isLastEnd ? [exit.point] : []),
      ].map((point) => apply(compose(toFirst, index.toCanvas(index.tile(tile))), point));
    });
    const comesBackTurned = closed && points.length % 2 === 1;
    return points.map((at, i) => {
      const over = startsOver === (i % 2 === 0);
      const isBoth = i === 0 && comesBackTurned;
      return { strip, at, over: over || isBoth, under: !over || isBoth };
    });
  });
}
