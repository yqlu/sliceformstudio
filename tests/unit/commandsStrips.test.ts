// Strip numbers and directions depend on the order of the tiles, and strips on which edges are joined. So
// comparing strips after joining, breaking and copying checks more than the groups themselves can show.
import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { CaseReplay, groupScenario } from '../support/commands.ts';
import { expectLengths, LENGTH_TOLERANCE } from '../support/compare.ts';
import type { RecordedStrip } from '../support/recordings.ts';
import { traceAll } from '../support/trace.ts';

function expectStrips(
  { design, strands, tiles }: CaseReplay,
  wanted: readonly (readonly RecordedStrip[])[] | null,
  where: string,
): void {
  traceAll(design, strands).forEach(({ strips }, g) => {
    // Strip view fails here in the legacy app, because it left a join half undone.
    if (!wanted) return;
    const recorded = defined(wanted[g], `${where} group ${g}`);
    expect(
      strips.map(({ closed, path }) => ({
        closed,
        path: path.map(({ strand, reversed }) => [tiles[g]?.indexOf(strand.tile), strand.strand, reversed]),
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
    const replay = new CaseReplay(scenario, spec);
    replay.play(({ strips }, where) => {
      if (strips !== undefined) expectStrips(replay, strips, where);
    });
  });
});
