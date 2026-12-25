import { expect } from 'vitest';
import { cutStrandIndex, defined, stripIndex, type TileId } from '../../src/core/brand.ts';
import { EDGE_UNIT } from '../../src/core/geometry/numeric.ts';
import { apply, type Point } from '../../src/core/geometry/space.ts';
import { distance } from '../../src/core/geometry/vector.ts';
import type { Design } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { DesignStrands, type StrandTable } from '../../src/core/pattern/strandsIn.ts';
import { pathOf } from '../../src/core/trace/path.ts';
import type { Strip, TracedGroup } from '../../src/core/trace/strip.ts';
import { lengthsOfPath, withExtensions } from '../../src/core/trace/stripLengths.ts';
import { strandsToTrace } from '../../src/core/trace/tileStrands.ts';
import { expectSame } from './compare.ts';
import { type Passage, passagesOf } from './passages.ts';

/** One group of a design, and the strands it was traced with. */
export interface TracedWith {
  readonly design: Design;
  readonly strands: StrandTable;
  readonly group: TracedGroup;
}

type Step = Strip['path'][number];

/**
 * The strips of a group, written down like those of another design that has the same tiles in the same places. Strands
 * can be numbered differently and run the other way, and so can strips. Loops can start anywhere, and over and under
 * can be swapped for all strips that are connected by crossings. Fails if anything else is different, or if a strand
 * is more than `tolerance` px away from its partner.
 */
export function writtenLike(wanted: TracedWith, actual: TracedWith, tolerance: number): TracedGroup {
  const { design, strands, group } = actual;
  const index = indexDesign(design);
  const strandIn = matchStrands(wanted, actual, tolerance);
  const stripOf = new Map(
    group.strips.flatMap((strip) => strip.path.map((step) => [nameOf(step), strip] as const)),
  );
  const tiles = new Map(
    strandsToTrace(index, index.surface(group.group), new DesignStrands(index, strands)).map((tile) => [
      tile.placed.id,
      tile,
    ]),
  );
  expect(group.strips.length).toBe(wanted.group.strips.length);
  const originals: Strip[] = [];
  const strips = wanted.group.strips.map((strip, i): Strip => {
    const path = strip.path.map((step) => strandIn(step));
    const original = defined(stripOf.get(nameOf(defined(path[0], 'step'))), 'strip');
    expect(isSameWalk(path, original), `strip ${i}`).toBe(true);
    originals.push(original);
    const { startsOver, closed } = strip;
    const again = pathOf({ ...original, path }, tiles);
    const { start, end } = original.extended;
    const extended = isBackwards(path, original) ? { start: end, end: start } : original.extended;
    const extension = design.settings.extension * EDGE_UNIT;
    const lengths = withExtensions(again, lengthsOfPath(again), extended, extension);
    return { index: stripIndex(i), path, closed, startsOver, extended, lengths };
  });
  expect(new Set(originals).size).toBe(originals.length);
  const rewritten = { ...group, strips };

  const [theirs, mine] = [onCanvas(wanted), onCanvas({ ...actual, group: rewritten })];
  expect(mine.length).toBe(theirs.length);
  mine.forEach((passage, i) => {
    const other = defined(theirs[i], 'crossing');
    const where = `crossing ${i} of strip ${passage.strip}`;
    expectSame(passage.strip, other.strip, where);
    expectSame(passage.over, other.over, `${where} over`);
    expectSame(passage.under, other.under, `${where} under`);
    expect(distance(passage.at, other.at), where).toBeLessThan(tolerance);
  });
  expectSameWeave(mine, onCanvas(actual), originals);
  return rewritten;
}

const nameOf = ({ strand: { tile, strand } }: Step): string => `${tile}/${strand}`;

/** Of an open strip. */
const isBackwards = ([first]: readonly Step[], { path }: Strip): boolean => {
  const last = path.at(-1);
  return Boolean(first && last && nameOf(first) === nameOf(last) && first.reversed !== last.reversed);
};

/** Whether a path is that of a strip, perhaps the other way, and from another strand on if it is a loop. */
function isSameWalk(path: readonly Step[], { path: other, closed }: Strip): boolean {
  const text = (steps: readonly Step[]) => steps.map((step) => `${nameOf(step)} ${step.reversed}`);
  const wanted = text(path);
  const back = other.toReversed().map((step) => ({ ...step, reversed: !step.reversed }));
  return [text(other), text(back)].some((steps) => {
    const from = closed ? steps.indexOf(defined(wanted[0], 'step')) : 0;
    return [...steps.slice(from), ...steps.slice(0, from)].join() === wanted.join();
  });
}

/** Finds the strand that is in the same place in the other design. Each one is found once. */
function matchStrands(wanted: TracedWith, actual: TracedWith, tolerance: number): (step: Step) => Step {
  const lines = ({ design, group }: TracedWith, tile: TileId) => {
    const index = indexDesign(design);
    const place = index.toCanvas(index.tile(tile));
    return defined(group.strands.get(tile), 'strands').map(({ vertices }) =>
      withoutTinyEnds(vertices.map((vertex) => apply(place, vertex))),
    );
  };
  const found = new Map<string, Step>();
  const tiles = indexDesign(wanted.design).tiles(wanted.group.group);
  const others = indexDesign(actual.design).tiles(actual.group.group);
  expect(others.length).toBe(tiles.length);
  tiles.forEach(({ id }, position) => {
    const tile = defined(others[position], 'tile').id;
    const [theirs, mine] = [lines(wanted, id), lines(actual, tile)];
    expect(mine.length, `strands of tile ${position}`).toBe(theirs.length);
    const free = new Set(mine.keys());
    theirs.forEach((line, strand) => {
      const [nearest] = [...free]
        .flatMap((i) =>
          [false, true].map((reversed) => {
            const other = defined(mine[i], 'line');
            return { i, reversed, apart: apart(line, reversed ? other.toReversed() : other) };
          }),
        )
        .sort((a, b) => a.apart - b.apart);
      const match = defined(nearest, 'strand');
      expect(match.apart, `strand ${strand} of tile ${position}`).toBeLessThan(tolerance);
      free.delete(match.i);
      found.set(`${id}/${strand}`, {
        strand: { tile, strand: cutStrandIndex(match.i) },
        reversed: match.reversed,
      });
    });
  });
  return (step) => {
    const { strand, reversed } = defined(found.get(nameOf(step)), 'strand');
    return { strand, reversed: reversed !== step.reversed };
  };
}

/**
 * px. In a tile that was typed with rounded numbers, a strand can have its last corner this close to its end. With an
 * exact shape, both are at the same place, and there is only the end.
 */
const TINY = 0.1;

const withoutTinyEnds = (line: readonly Point<'canvas'>[]): readonly Point<'canvas'>[] => {
  const ends = [line[0], line.at(-1)];
  return line.filter((point) => ends.every((end) => !end || end === point || distance(end, point) > TINY));
};

const apart = (a: readonly Point<'canvas'>[], b: readonly Point<'canvas'>[]): number =>
  a.length === b.length
    ? Math.max(...a.map((point, i) => distance(point, defined(b[i], 'vertex'))))
    : Number.POSITIVE_INFINITY;

interface PassageOnCanvas extends Omit<Passage, 'at'> {
  readonly at: Point<'canvas'>;
}

function onCanvas({ design, group }: TracedWith): readonly PassageOnCanvas[] {
  const { toCanvas } = indexDesign(design).group(group.group);
  return passagesOf(design, group).map((passage) => ({ ...passage, at: apply(toCanvas, passage.at) }));
}

/** px. The same crossing, seen from two tiles. Edges that are joined can be this far apart in old files. */
const SAME_CROSSING = 1.5;

/** `originals` has the strip that each strip of the first list was called in the second. */
function expectSameWeave(
  rewritten: readonly PassageOnCanvas[],
  original: readonly PassageOnCanvas[],
  originals: readonly Strip[],
): void {
  const byStrip = (all: readonly PassageOnCanvas[], strip: number) => all.filter((p) => p.strip === strip);
  /** For each strip, whether it was on the same level before. */
  const levels = originals.map(({ index }, strip) => {
    const before = byStrip(original, index);
    const same = byStrip(rewritten, strip).flatMap(({ at, over, under }) => {
      const here = before.filter((other) => distance(other.at, at) < SAME_CROSSING);
      // Where a strip crosses itself, it is there twice and on both levels.
      return here.length === 1 && over !== under ? [here[0]?.over === over] : [];
    });
    expect(new Set(same).size, `levels of strip ${strip}`).toBeLessThan(2);
    return same[0];
  });
  rewritten.forEach((passage, i) => {
    for (const other of rewritten.slice(i + 1)) {
      if (distance(other.at, passage.at) > SAME_CROSSING) continue;
      const [one, two] = [levels[passage.strip], levels[other.strip]];
      if (one !== undefined && two !== undefined)
        expect(one, `strips ${passage.strip}, ${other.strip}`).toBe(two);
    }
  });
}
