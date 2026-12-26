// Every edit of a painted design traces all of its strips, so nothing may be worked out more often than necessary.
import { expect, test, vi } from 'vitest';
import { mergeNearParallel } from '../../src/core/pattern/merge.ts';
import { lengthsOfStep } from '../../src/core/trace/path.ts';
import { traceDesign } from '../../src/core/trace/traceDesign.ts';
import { openExact } from '../support/compare.ts';

vi.mock('../../src/core/pattern/merge.ts', { spy: true });
vi.mock('../../src/core/trace/path.ts', { spy: true });

test.each(['gallery/strata', 'gallery/festival_colored'])(
  '%s: merges the strands of each kind of tile once, and measures each strand of a strip once',
  (name) => {
    const design = openExact(name);
    const kinds = new Set(design.groups.flatMap(({ tiles }) => tiles.map(({ def }) => def)));
    vi.mocked(mergeNearParallel).mockClear();
    vi.mocked(lengthsOfStep).mockClear();
    const [traced] = traceDesign({ ...design, groups: [...design.groups] });
    const steps = traced?.strips.flatMap(({ path }) => path) ?? [];
    expect(vi.mocked(mergeNearParallel)).toHaveBeenCalledTimes(kinds.size);
    expect(vi.mocked(lengthsOfStep)).toHaveBeenCalledTimes(steps.length);
  },
);
