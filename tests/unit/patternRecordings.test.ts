import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import { isDrawn } from '../../src/core/model/tile.ts';
import { mergeNearParallel } from '../../src/core/pattern/merge.ts';
import { openCorpus } from '../support/compare.ts';
import { generateStrands } from '../support/drawn.ts';
import { expectStrands } from '../support/pattern.ts';
import { DESIGNS, type RecordedMotif, recordedDesign } from '../support/recordings.ts';

const drawn = new Map<RecordedMotif['name'], number>();

describe.each(DESIGNS)('%s', (name) => {
  const { design, storedStrands } = openCorpus(name);
  const recorded = recordedDesign(name);

  test('generates the recorded strands, in the same order and direction', () => {
    recorded.palette.forEach(({ motif, regenerated }, t) => {
      const def = defined(design.palette[t], 'definition');
      expectStrands(
        isDrawn(def) ? generateStrands(def) : [],
        regenerated ?? [],
        shapeEdges(def.shape).length,
        `tile ${t}`,
      );
      if (motif && regenerated) drawn.set(motif.name, (drawn.get(motif.name) ?? 0) + 1);
    });
  });

  test('merges nearly parallel segments of the strands in the file', () => {
    const polygonIDs = recorded.palette.map((tile) => tile.polygonID);
    for (const { polygonID, strands } of recorded.traced.merged) {
      // The recording has the first placed tile of each definition.
      const def = design.palette[polygonIDs.indexOf(polygonID)];
      if (!def) continue;
      // The legacy app leaves inferred strands as they are. Other tests compare those.
      if (!isDrawn(def)) continue;
      const merged = mergeNearParallel(defined(storedStrands.get(def.id), 'stored strands'), def.shape);
      expectStrands(merged, strands, shapeEdges(def.shape).length, `tile ${polygonID}`);
    }
  });
});

test('the designs use every kind of motif', () => {
  expect(Object.fromEntries(drawn)).toEqual({
    Star: 74,
    Hankin: 91,
    Rosette: 29,
    Custom: 107,
    'Extended Rosette': 4,
  });
});
