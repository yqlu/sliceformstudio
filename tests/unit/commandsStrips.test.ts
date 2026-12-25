// Strip numbers and directions depend on the order of the tiles, and strips on which edges are joined. So
// comparing strips after joining, breaking and copying checks more than the groups themselves can show.
import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { traceGroup } from '../../src/core/trace/traceGroup.ts';
import { CaseReplay, groupScenario } from '../support/commands.ts';
import { expectLengths, LENGTH_TOLERANCE } from '../support/compare.ts';
import type { RecordedStrip } from '../support/recordings.ts';

function expectStrips(
  { design, strands }: CaseReplay,
  wanted: readonly (readonly RecordedStrip[])[] | null,
  where: string,
): void {
  const index = indexDesign(design);
  design.groups.forEach(({ id }, g) => {
    const traced = traceGroup(design, id, strands);
    if (!traced.ok) throw new Error(`${where}: ${traced.error.kind}`);
    // Strip view fails here in the legacy app, because it left a join half undone.
    if (!wanted) return;
    const recorded = defined(wanted[g], `${where} group ${g}`);
    const { strips } = traced.value;
    expect(
      strips.map(({ closed, path }) => ({
        closed,
        path: path.map(({ strand, reversed }) => [index.tile(strand.tile).position, strand.strand, reversed]),
      })),
      `${where} group ${g}`,
    ).toEqual(
      recorded.map(({ closed, path }) => ({
        closed,
        path: path.map(({ tile, strand, reversed }) => [tile, strand, reversed]),
      })),
    );
    recorded.forEach(({ lengths }, i) => {
      const strip = defined(strips[i], 'strip');
      expectLengths(strip.lengths, lengths, LENGTH_TOLERANCE, `${where} group ${g} strip ${i}`);
    });
  });
}

describe.each(['joins', 'breaks', 'copies', 'non-planar'] as const)('%s', (name) => {
  const scenario = groupScenario(name);
  const traced = scenario.cases.filter(({ steps }) => steps.some((step) => step.strips !== undefined));
  test.each(traced.map((spec) => [spec.name, spec] as const))('%s', (_, spec) => {
    const replay = new CaseReplay(scenario, spec.start);
    spec.steps.forEach((step, i) => {
      const where = `step ${i} (${step.action.kind})`;
      replay.step(step, where);
      if (step.strips !== undefined) expectStrips(replay, step.strips, where);
    });
  });
});
