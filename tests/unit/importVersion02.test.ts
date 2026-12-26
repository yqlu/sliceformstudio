import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import type { Design } from '../../src/core/model/design.ts';
import { allTiles, indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import { placeStrands } from '../../src/core/pattern/place.ts';
import { matchStrands } from '../../src/core/pattern/strand.ts';
import { openText } from '../support/compare.ts';
import { strandsOn } from '../support/drawn.ts';
import { expectStrands } from '../support/pattern.ts';
import { type RecordedState, type RecordedStrand, recordedScenario } from '../support/recordings.ts';
import { specsFrom } from '../support/trace.ts';

/** [group][tile] */
type Placed = readonly (readonly (readonly RecordedStrand[])[])[];
interface Version02 {
  readonly input: string;
  readonly design: RecordedState;
  readonly placed: Placed;
  readonly saveAndReload: { readonly savedText: string; readonly placed: Placed };
}
const recorded =
  recordedScenario<Readonly<Record<'withSections' | 'withoutSections', Version02>>>('version-02');

/** Inferred strands can run the other way. Those of a Custom motif are numbered by its patterns. */
function expectPlaced(design: Design, wanted: Placed): void {
  const index = indexDesign(design);
  design.groups.forEach((group, g) => {
    index.tiles(group.id).forEach(({ id, def }, t) => {
      const strands = defined(wanted[g]?.[t], 'recorded tile');
      const now = strandsOn(design, id).strands;
      const sides = shapeEdges(def.shape).length;
      if (def.motif.kind === 'star') {
        expectStrands(now, strands, sides, `tile ${g}/${t}`);
      } else {
        const before = placeStrands(def.shape, specsFrom(strands, sides));
        expect(now).toHaveLength(before.length);
        expect(matchStrands(before, now)).toEqual(before.map((_, s) => s));
      }
    });
  });
}

// starter/848 with its squares inferred, and one of its octagons with another star than the rest.
describe('a version 0.2 file', () => {
  test.each(['withSections', 'withoutSections'] as const)('%s keeps the strands of every tile', (which) => {
    const { input, design: wanted } = recorded[which];
    const { design } = openText(input);
    // The legacy app rebuilds crossings only for the palette. Without sections in the file it has none for the
    // placed tiles, so both files are compared with the recording that has them.
    expectPlaced(design, recorded.withSections.placed);
    expect(design.settings).toEqual(wanted.settings);
    expect(wanted.palette.map(({ motif }) => motif?.name)).toEqual(['Infer', 'Star']);
    // The octagon has become a kind of tile of its own, and the squares see that.
    const [square, octagon, own] = design.palette;
    expect(design.palette.map(({ motif }) => motif.kind)).toEqual(['infer', 'star', 'custom']);
    expect(own?.shape).toEqual(octagon?.shape);
    const uses = design.palette.map(
      ({ id }) => allTiles(indexDesign(design)).filter(({ def }) => def.id === id).length,
    );
    expect(uses[2]).toBe(1);
    expect(uses[0]).toBe(4);
    expect(square?.motif).toEqual({ kind: 'infer' });
  });

  test.each(['withSections', 'withoutSections'] as const)(
    '%s loses strands that only one tile has when it is saved as version 0.3',
    (which) => {
      const { savedText, placed } = recorded[which].saveAndReload;
      const { design } = openText(savedText);
      expect(design.palette.map(({ motif }) => motif.kind)).toEqual(['infer', 'star']);
      const index = indexDesign(design);
      design.groups.forEach((group, g) => {
        index.tiles(group.id).forEach(({ id, def }, t) => {
          const strands = defined(placed[g]?.[t], 'recorded tile');
          const now = strandsOn(design, id).strands;
          if (def.motif.kind !== 'infer') {
            expectStrands(now, strands, shapeEdges(def.shape).length, `tile ${g}/${t}`);
            return;
          }
          // The legacy app left the squares empty until someone pressed Infer again.
          expect(strands).toEqual([]);
          expect(now.length).toBeGreaterThan(0);
        });
      });
    },
  );
});
