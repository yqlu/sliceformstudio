import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { defined, degrees } from '../../../src/core/brand.ts';
import { apply } from '../../../src/core/geometry/space.ts';
import { type Design, EMPTY_DESIGN } from '../../../src/core/model/design.ts';
import type { Motif } from '../../../src/core/model/tile.ts';
import { createEditorStore } from '../../../src/editor/store/createEditorStore.ts';
import { stripViewOf } from '../../../src/editor/tracing/stripView.ts';
import { idSource } from '../../support/compare.ts';
import { type Choice, choice, commandFrom, EXACT_TILES } from '../../support/randomCommands.ts';

const MOTIF: Motif = { kind: 'hankin', angle: degrees(60), offset: 0 };
/** Every other tile has strands. */
const PALETTE = EXACT_TILES.map((def, i) => (i % 2 === 0 ? { ...def, motif: MOTIF } : def));

/** All that can be seen of the strips, to a hundredth of a px. */
function drawnStrips(design: Design): unknown {
  const places = new Map(design.groups.map(({ id, toCanvas }) => [id, toCanvas]));
  const strips = stripViewOf(design).strips.map(({ ref, drawn }) =>
    drawn.outline
      .flat()
      .map((corner) => apply(defined(places.get(ref.group), 'place'), corner))
      .map(({ x, y }) => `${Math.round(x * 100)} ${Math.round(y * 100)}`)
      .join(' '),
  );
  return [design.settings.thickness, ...strips.toSorted()];
}

/** Not those that nobody can see anywhere: a crop, paint on strands that aren't there, and moves of less than a px. */
const isVisible = ({ kind, by }: Choice): boolean =>
  !['setCrop', 'setColors', 'bringToFront'].includes(kind) && Math.hypot(by.e, by.f) > 1;

test('undo leaves strip view if nothing changes there, and only then', () => {
  let stayed = 0;
  let left = 0;
  fc.assert(
    fc.property(fc.array(choice.filter(isVisible), { maxLength: 12, size: 'max' }), (choices) => {
      const now = createEditorStore(idSource('new')).getState;
      now().open({ ...EMPTY_DESIGN, palette: PALETTE }, 'test');
      for (const made of choices) now().run(commandFrom(now().design, made));
      while (now().past.length > 0) {
        now().setMode('strips');
        const before = drawnStrips(now().design);
        now().undo();
        const isStrips = now().mode.kind === 'strips';
        if (isStrips) stayed++;
        else left++;
        if (isStrips) expect(drawnStrips(now().design)).not.toEqual(before);
        else expect(drawnStrips(now().design)).toEqual(before);
      }
    }),
    { seed: 20150729, numRuns: 300 },
  );
  expect(Math.min(stayed, left)).toBeGreaterThan(200);
});
