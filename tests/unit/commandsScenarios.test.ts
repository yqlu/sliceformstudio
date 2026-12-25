import { describe, test } from 'vitest';
import { CaseReplay, groupScenario } from '../support/commands.ts';

describe.each(['measured', 'exact'] as const)('from files opened with %s positions', (positions) => {
  describe.each(['joins', 'breaks', 'copies', 'non-planar'] as const)('%s', (name) => {
    const scenario = groupScenario(name);
    test.each(scenario.cases.map((spec) => [spec.name, spec] as const))('%s', (_, spec) => {
      new CaseReplay(scenario, spec, positions === 'exact').play();
    });
  });
});
