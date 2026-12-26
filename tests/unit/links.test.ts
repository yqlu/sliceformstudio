// Links glue edges where they are. They hold no group together, but strips, weave and paint run across them.
import { describe, expect, test } from 'vitest';
import { defined, degrees, edgeIndex } from '../../src/core/brand.ts';
import type { Command } from '../../src/core/commands/command.ts';
import { polygonArea, signedArea } from '../../src/core/geometry/polygon.ts';
import { compose, rotation, translation } from '../../src/core/geometry/space.ts';
import { type Design, EMPTY_DESIGN, type Join } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { outlineStrips } from '../../src/core/trace/outline.ts';
import { traceDesign } from '../../src/core/trace/traceDesign.ts';
import { regularTileDef } from '../../src/core/typed/newTileDef.ts';
import { type EdgeAt, edgeAt, groupAt, mustRun } from '../support/commands.ts';
import { idSource, openExact } from '../support/compare.ts';
import { uncropped } from '../support/crops.ts';
import { shownStrips } from '../support/paint.ts';
import { DESIGNS } from '../support/recordings.ts';
import { asOtherNet, conflictCount, stripsByStrands } from '../support/surfaces.ts';

const newId = idSource('new');
const run = (design: Design, ...commands: readonly Command[]): Design =>
  commands.reduce((now, command) => mustRun(now, command, newId), design);
const kinds = ({ groups }: Design) => groups.map(({ kind, tiles }) => `${kind} ${tiles.length}`);

const STAR = { kind: 'star', angle: degrees(60), depth: 1 } as const;

/** Squares with a star, one after the other, in rows of these lengths that lie apart. */
function rows(...lengths: readonly number[]): Design {
  const made = regularTileDef(4, newId);
  if (!made.ok) throw new Error('Refused');
  const def = made.value.id;
  return lengths.reduce<Design>(
    (before, length, row) => {
      const at = compose(translation<'canvas'>(300 * row, 40 * row), rotation<'group', 'canvas'>(row));
      let design = run(before, { kind: 'placeTile', def, at });
      for (let i = 1; i < length; i++) {
        const fixed = edgeAt(design, [row, i - 1, 1]);
        design = run(design, { kind: 'joinEdges', fixed, moving: { def, edge: edgeIndex(3, 4) } });
      }
      return design;
    },
    run(EMPTY_DESIGN, { kind: 'addTileDef', def: { ...made.value, motif: STAR } }),
  );
}
const linkOf = (design: Design, a: EdgeAt, b: EdgeAt): Join => ({
  a: edgeAt(design, a),
  b: edgeAt(design, b),
});
const linked = (design: Design, ...pairs: readonly (readonly [EdgeAt, EdgeAt])[]): Design =>
  run(design, ...pairs.map(([a, b]): Command => ({ kind: 'linkEdges', link: linkOf(design, a, b) })));

describe('linking', () => {
  test('changes no group, also if both are exact', () => {
    const before = rows(2, 3);
    const after = linked(before, [
      [0, 0, 0],
      [1, 2, 2],
    ]);
    expect(kinds(after)).toEqual(['exact 2', 'exact 3']);
    expect(after.groups).toBe(before.groups);
    expect(after.links).toEqual([linkOf(before, [0, 0, 0], [1, 2, 2])]);
  });

  test('lets strips run on, and undoing it cuts them again', () => {
    const apart = rows(1, 1);
    const glued = linked(apart, [
      [0, 0, 1],
      [1, 0, 3],
    ]);
    expect(traceDesign(apart).map(({ strips }) => strips.length)).toEqual([4, 4]);
    expect(traceDesign(glued).map(({ strips }) => strips.length)).toEqual([6]);
    const broken = run(glued, { kind: 'breakEdge', edge: edgeAt(glued, [1, 0, 3]) });
    expect(broken).toEqual(apart);
    expect(broken.groups).toBe(apart.groups);
  });

  test('draws a strip in each tile, also where it runs straight from one link to the next', () => {
    const straight = {
      edges: { kind: 'every', interval: 4, start: 1, span: 2 },
      startOffset: 0,
      endOffset: 0,
      symmetry: 'none',
      controlPoints: [],
    } as const;
    const apart = rows(1, 1, 1, 1);
    const [def] = apart.palette;
    const motif = { kind: 'custom', templates: [straight] } as const;
    const design = linked(
      run(apart, { kind: 'setMotifs', motifs: [{ def: defined(def, 'square').id, motif }] }),
      [
        [0, 0, 3],
        [1, 0, 1],
      ],
      [
        [1, 0, 3],
        [2, 0, 1],
      ],
      [
        [2, 0, 3],
        [3, 0, 1],
      ],
    );
    const [surface, ...others] = traceDesign(design);
    expect(others).toEqual([]);
    const [outline] = outlineStrips(design, defined(surface, 'surface'));
    const areas = outline?.map((polygon) => polygonArea(polygon));
    const width = design.settings.thickness + 0.2;
    expect(areas).toEqual(Array(4).fill(expect.closeTo(50 * width, 1)));
  });

  test('a surface counts its groups in the order of the links, whichever is in front', () => {
    const design = linked(
      rows(1, 1, 1, 1),
      [
        [2, 0, 0],
        [0, 0, 0],
      ],
      [
        [0, 0, 1],
        [3, 0, 1],
      ],
    );
    const id = (g: number) => groupAt(design, g);
    const surfaces = (now: Design) => indexDesign(now).surfaces.map(({ groups }) => groups);
    expect(surfaces(design)).toEqual([[id(1)], [id(2), id(0), id(3)]]);
    for (const g of [0, 2, 3]) {
      const raised = run(design, { kind: 'bringToFront', group: id(g) });
      expect(indexDesign(raised).surface(id(g)).groups).toEqual([id(2), id(0), id(3)]);
      expect(traceDesign(raised)).toEqual(traceDesign(design));
    }
    expect(surfaces(run(design, { kind: 'bringToFront', group: id(1) }))).toEqual([
      [id(2), id(0), id(3)],
      [id(1)],
    ]);
  });
});

describe('strips, weave and paint are the same if a design is drawn as another net', () => {
  const several = DESIGNS.filter((name) => (openExact(name).groups[0]?.tiles.length ?? 0) > 1);
  test.each(several)('%s', (name) => {
    // A crop is an outline on the drawing.
    const design = uncropped(openExact(name));
    const net = asOtherNet(design);
    expect(net.links.length).toBeGreaterThan(design.links.length);
    expect(stripsByStrands(net)).toEqual(stripsByStrands(design));
    expect(conflictCount(net)).toBe(conflictCount(design));
    if (design.groups[0]?.kind === 'exact') expect(kinds(net).slice(0, 2).join()).not.toContain('measured');
  });
});

describe('moving one group of a surface', () => {
  const design = asOtherNet({ ...openExact('gallery/rampart_colored') });
  const [, other] = design.groups;
  const { id, toCanvas } = defined(other, 'group');
  const place = compose(translation<'canvas'>(-900, 420), rotation<'canvas'>(-2));
  const moved = run(design, { kind: 'transformGroup', group: id, toCanvas: compose(place, toCanvas) });

  test('changes neither strips nor paint nor any other group', () => {
    expect(moved.colors).toBe(design.colors);
    expect(moved.groups[0]).toBe(design.groups[0]);
    expect(stripsByStrands(moved)).toEqual(stripsByStrands(design));
    const paths = (now: Design) => traceDesign(now).map(({ strips }) => strips);
    expect(paths(moved)).toEqual(paths(design));
  });

  test('moves its parts of the strips along, which jump at the links', () => {
    // How the clipping library divides the same shape into polygons depends on where it is, and says nothing.
    const areas = (now: Design) =>
      traceDesign(now).flatMap((traced) =>
        outlineStrips(now, traced).map((pieces) =>
          pieces.reduce((sum, polygon) => sum + signedArea(polygon), 0),
        ),
      );
    const before = areas(design);
    areas(moved).forEach((area, strip) => {
      expect(Math.abs(area - defined(before[strip], 'strip')), `strip ${strip}`).toBeLessThan(0.1);
    });
  });
});

describe('breaking', () => {
  /** A ring of four squares in a row, with a link from end to end. */
  const ring = () =>
    linked(rows(4), [
      [0, 3, 1],
      [0, 0, 3],
    ]);

  test('a link takes nothing else along, and nothing moves', () => {
    const design = ring();
    const broken = run(design, { kind: 'breakEdge', edge: edgeAt(design, [0, 0, 3]) });
    expect(broken.links).toEqual([]);
    expect(broken.groups).toBe(design.groups);
  });

  test('a join splits the group by its joins only, and the link stays', () => {
    const design = ring();
    const broken = run(design, { kind: 'breakEdge', edge: edgeAt(design, [0, 1, 1]) });
    expect(kinds(broken)).toEqual(['exact 2', 'exact 2']);
    expect(broken.links).toBe(design.links);
    expect(indexDesign(broken).surfaces).toHaveLength(1);
  });

  test('one of the 8 links of Rampart leaves the other 7 and all joins', () => {
    const design = openExact('gallery/rampart');
    for (const link of design.links) {
      const broken = run(design, { kind: 'breakEdge', edge: link.b });
      expect(broken.groups).toBe(design.groups);
      expect(broken.links).toEqual(design.links.filter((other) => other !== link));
    }
  });
});

describe('joining two groups that are linked', () => {
  test('makes joins of links whose edges come to lie on each other, and the rest stays linked', () => {
    // Two rows of two squares, glued at both of the edges that will touch and at two that won't.
    const design = linked(
      rows(2, 2),
      [
        [0, 1, 2],
        [1, 0, 2],
      ],
      [
        [1, 0, 0],
        [0, 0, 0],
      ],
      [
        [0, 0, 3],
        [1, 1, 0],
      ],
    );
    const fixed = edgeAt(design, [0, 0, 2]);
    const moving = edgeAt(design, [1, 1, 2]);
    const joined = run(design, { kind: 'joinEdges', fixed, moving });
    expect(kinds(joined)).toEqual(['exact 4']);
    expect(indexDesign(joined).joins(groupAt(joined, 0))).toHaveLength(4);
    expect(joined.links).toEqual(design.links.slice(1));
  });

  test('is possible for measured positions too', () => {
    const design = asOtherNet(openExact('gallery/altair'));
    expect(kinds(design).join()).toContain('measured');
    const [link] = design.links;
    // Whoever wants to put them together breaks one link and joins its edges.
    const { a, b } = defined(link, 'link');
    const apart = run(design, { kind: 'breakEdge', edge: a });
    const joined = run(apart, { kind: 'joinEdges', fixed: a, moving: b });
    expect(joined.links).toEqual([]);
    expect(joined.groups).toHaveLength(1);
    const [before] = [openExact('gallery/altair')];
    expect(indexDesign(joined).joins(groupAt(joined, 0))).toHaveLength(
      indexDesign(before).joins(groupAt(before, 0)).length,
    );
  });
});

describe('a copy of a linked group', () => {
  const design = asOtherNet(openExact('gallery/rampart_colored'));
  test.each([0, 1])('takes along all that is linked to it: group %d', (g) => {
    const copied = run(design, { kind: 'copyGroup', group: groupAt(design, g) });
    expect(copied.groups).toHaveLength(4);
    expect(copied.links).toHaveLength(2 * design.links.length);
    const { surfaces } = indexDesign(copied);
    expect(surfaces.map(({ groups }) => groups.length)).toEqual([2, 2]);
    // The one that was copied comes last.
    expect(copied.groups.at(-1)?.tiles).toHaveLength(defined(design.groups[g], 'group').tiles.length);
    const strips = (surface: number) => {
      const { group } = defined(traceDesign(copied)[surface], 'surface');
      return shownStrips(copied)
        .filter((strip) => strip.group.group === group)
        .map(({ strip, color }) => [strip.lengths, strip.startsOver, color]);
    };
    expect(strips(1)).toEqual(strips(0));
  });

  test('deleting one group takes its links along and leaves the other', () => {
    const deleted = run(design, { kind: 'deleteGroup', group: groupAt(design, 0) });
    expect(deleted.groups).toEqual([design.groups[1]]);
    expect(deleted.links.length).toBeLessThan(design.links.length);
    const tiles = new Set(deleted.groups.flatMap((group) => group.tiles.map(({ id }) => id)));
    expect(deleted.links.every(({ a, b }) => tiles.has(a.tile) && tiles.has(b.tile))).toBe(true);
    expect(run(design, { kind: 'clearCanvas' }).links).toEqual([]);
  });
});
