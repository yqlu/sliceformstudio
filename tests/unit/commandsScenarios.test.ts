import { describe, test } from 'vitest';
import { CaseReplay, groupScenario } from '../support/commands.ts';

describe.each(['joins', 'breaks', 'copies', 'non-planar'] as const)('%s', (name) => {
  const scenario = groupScenario(name);
  test.each(scenario.cases.map((spec) => [spec.name, spec] as const))('%s', (_, spec) => {
    const replay = new CaseReplay(scenario, spec.start);
    spec.steps.forEach((step, i) => {
      replay.step(step, `step ${i} (${step.action.kind})`);
    });
  });
});
