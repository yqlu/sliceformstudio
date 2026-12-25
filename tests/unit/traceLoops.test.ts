// It makes no difference which strand a loop is said to start with.
import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { outlineStrips } from '../../src/core/trace/outline.ts';
import type { Strip, TracedGroup } from '../../src/core/trace/strip.ts';
import { corpusText, recordedScenario } from '../support/recordings.ts';
import { openStored, traceAll } from '../support/trace.ts';
import { expectOutlines } from '../support/traceOutlines.ts';

/** The same loop, starting with another strand. `startsOver` goes with the first crossing from there on. */
function startingAt(strip: Strip, skipped: number, strands: TracedGroup['strands']): Strip {
  const steps = strip.path.map(({ strand: { tile, strand: number }, reversed }) => {
    const { start, end, crossings } = defined(strands.get(tile)?.[number], 'strand');
    return { tile, inside: crossings.length, entry: reversed ? end : start, exit: reversed ? start : end };
  });
  const crossesBefore = (i: number) => {
    const [from, to] = [defined(steps.at(i - 1), 'strand'), defined(steps[i], 'strand')];
    return from.exit.crosses && !(from.tile === to.tile && from.exit.edge === to.entry.edge);
  };
  const passed = steps
    .slice(0, skipped)
    .reduce((sum, { inside }, i) => sum + inside + Number(crossesBefore(i)), 0);
  return {
    ...strip,
    path: [...strip.path.slice(skipped), ...strip.path.slice(0, skipped)],
    startsOver: strip.startsOver === (passed % 2 === 0),
  };
}

const NAMES = ['gallery/estuary', 'gallery/garden_colored', 'old/fireworks_175_tiles'];
const SMALL = ['loop creased at the seam', 'loop straight at the seam', 'loop without creases'];
const small = recordedScenario<readonly { readonly name: string; readonly input: string }[]>('strip-joints');

describe.each([
  ...NAMES.map((name) => ({ name, text: corpusText(name) })),
  ...small.filter(({ name }) => SMALL.includes(name)).map(({ name, input }) => ({ name, text: input })),
])('$name', ({ text }) => {
  const { design, storedStrands } = openStored(text);
  const traced = traceAll(design, storedStrands);

  test.each([1, 2, 5])('drawn from %d strands further on', (skipped) => {
    let loops = 0;
    const turned = traced.map((group) => ({
      ...group,
      strips: group.strips.map((strip) => {
        if (!strip.closed) return strip;
        loops++;
        return startingAt(strip, skipped % strip.path.length, group.strands);
      }),
    }));
    expect(loops).toBeGreaterThan(0);
    const flat = (groups: readonly TracedGroup[]) =>
      groups.map((group) =>
        outlineStrips(design, group).map((outline) =>
          outline.map((polygon) => polygon.flatMap(({ x, y }) => [x, y])),
        ),
      );
    expectOutlines(
      turned.map((group) => outlineStrips(design, group)),
      flat(traced),
      0.01,
    );
  });
});
