import { describe, expect, test } from 'vitest';
import type { Design } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import { generateStrands } from '../../src/core/pattern/generate.ts';
import { placeStrands } from '../../src/core/pattern/place.ts';
import type { Strand } from '../../src/core/pattern/strand.ts';
import { openText } from '../support/compare.ts';
import { expectStrands } from '../support/pattern.ts';
import { type RecordedState, type RecordedStrand, recordedScenario } from '../support/recordings.ts';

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

/** What the app shows on each tile. Only the motifs are kept, so these are not the strands from the file. */
function shownOn(design: Design): readonly (readonly { strands: readonly Strand[]; sides: number }[])[] {
  const index = indexDesign(design);
  return design.groups.map((group) =>
    index.tiles(group.id).map(({ tile, def }) => ({
      strands: tile.ownStrands ? placeStrands(def.shape, tile.ownStrands) : generateStrands(def),
      sides: shapeEdges(def.shape).length,
    })),
  );
}

function expectPlaced(design: Design, wanted: Placed): void {
  const shown = shownOn(design);
  expect(shown.map((group) => group.map(({ strands }) => strands.length))).toEqual(
    wanted.map((group) => group.map((strands) => strands.length)),
  );
  shown.forEach((group, g) => {
    group.forEach(({ strands, sides }, t) => {
      expectStrands(strands, wanted[g]?.[t] ?? [], sides, `tile ${g}/${t}`);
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
    expect(design.palette.map(({ motif }) => motif.kind)).toEqual(['infer', 'star']);
    expect(wanted.palette.map(({ motif }) => motif?.name)).toEqual(['Infer', 'Star']);
    const own = design.groups.flatMap(({ tiles }) => tiles.filter((tile) => tile.ownStrands));
    expect(own).toHaveLength(5);
  });

  test.each(['withSections', 'withoutSections'] as const)(
    '%s loses strands that only one tile has when it is saved as version 0.3',
    (which) => {
      const { savedText, placed } = recorded[which].saveAndReload;
      expectPlaced(openText(savedText).design, placed);
    },
  );
});
