// The paper that 3D shows has to be what somebody cuts with the templates.
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined, groupId, stripIndex } from '../../src/core/brand.ts';
import { EDGE_UNIT } from '../../src/core/geometry/numeric.ts';
import { point } from '../../src/core/geometry/space.ts';
import type { Design } from '../../src/core/model/design.ts';
import {
  type Node,
  type PaperStrip,
  type Place,
  paperHeight,
  paperOf,
} from '../../src/core/paper/paperStrips.ts';
import { inSpace, runsOf, slitFor } from '../../src/core/paper/shape.ts';
import type { Strip, StripLengths } from '../../src/core/trace/strip.ts';
import { traceDesign } from '../../src/core/trace/traceDesign.ts';
import { stripAt, stripViewOf } from '../../src/editor/tracing/stripView.ts';
import { mustRun } from '../support/commands.ts';
import { idSource, openExact } from '../support/compare.ts';
import { randomDesign } from '../support/randomDesign.ts';
import { DESIGNS } from '../support/recordings.ts';
import { asOtherNet } from '../support/surfaces.ts';

const paperIn = (design: Design) => paperOf(design, traceDesign(design));
const stripsIn = (design: Design) => traceDesign(design).flatMap(({ strips }) => strips);
const distance = (a: Node, b: Node): number => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * px. Two strips cross at the same place in 3D, but each template measures along its own strand. At an edge between tiles, these
 * can be a bit apart.
 */
const NEAR = 1.5;

/** Where the slits of a template are, from its start. */
function slitsOnSheet(lengths: StripLengths): readonly number[] {
  let along = 0;
  return lengths.flatMap((part) =>
    part.flatMap((length, i) => {
      along += length;
      return i < part.length - 1 ? [along] : [];
    }),
  );
}
/** Where the slits of the paper are, and where it is apart because edges are linked. */
function placesAlong({ nodes }: PaperStrip): {
  readonly slits: readonly number[];
  readonly jumps: readonly number[];
} {
  const [slits, jumps]: [number[], number[]] = [[], []];
  let along = 0;
  nodes.forEach((node, i) => {
    const before = nodes[i - 1];
    if (before && !node.jumps) along += distance(before, node);
    if (node.cut) slits.push(along);
    if (node.jumps) jumps.push(along);
  });
  return { slits, jumps };
}
const lengthOf = ({ nodes, closed }: PaperStrip): number =>
  nodes.reduce((sum, node, i) => {
    const before = nodes[i - 1] ?? (closed ? nodes.at(-1) : undefined);
    return before && !node.jumps ? sum + distance(before, node) : sum;
  }, 0);

/**
 * Whether the paper is cut where the template says so. Only a slit right at a linked edge is missing: there, the strip that
 * crosses is somewhere else on the canvas. A strip can also end at one, behind its extension.
 */
function isCutAs({ links, settings }: Design, paper: PaperStrip, { lengths, closed }: Strip): boolean {
  const { slits, jumps } = placesAlong(paper);
  const sheet = slitsOnSheet(lengths);
  if (!closed) {
    const isNear = (one: number, other: number) => Math.abs(one - other) < NEAR;
    if (links.length === 0)
      return slits.length === sheet.length && slits.every((one, i) => isNear(one, sheet[i] ?? Number.NaN));
    const tip = settings.extension * EDGE_UNIT;
    const places = [...slits, ...jumps, tip, lengthOf(paper) - tip];
    return (
      slits.every((one) => sheet.some((other) => isNear(one, other))) &&
      sheet.every((one) => places.some((other) => isNear(one, other)))
    );
  }
  // A template can start anywhere on a loop, and the tab repeats what is there. With linked edges, the paper starts at one.
  const round = lengthOf(paper);
  const isNear = (one: number, other: number) => {
    const apart = Math.abs(one - other) % round;
    return Math.min(apart, round - apart) < NEAR;
  };
  const places = [...slits, ...(paper.closed ? [] : [0, ...jumps])];
  const [first] = sheet;
  if (first === undefined) return slits.length === 0;
  return places.some((start) => {
    const turned = sheet.map((one) => one - first + start);
    return (
      slits.every((one) => turned.some((other) => isNear(one, other))) &&
      turned.every((one) => places.some((other) => isNear(one, other)))
    );
  });
}

/** Each slit has one that it goes into, from the other side. Not where strips can't be put together. */
function expectPartners(paper: readonly PaperStrip[], conflicts: number): void {
  const cuts = paper.flatMap((strip) =>
    strip.nodes.flatMap((node) => (node.cut ? [{ strip, node, cut: node.cut }] : [])),
  );
  const alone = cuts.filter(
    ({ node, cut }) =>
      !cuts.some((other) => other.cut.over !== cut.over && distance(other.node, node) < 0.001),
  );
  if (conflicts === 0) expect(alone).toEqual([]);
  for (const { cut } of cuts) {
    expect(cut.across.length).toBeGreaterThan(0);
    for (const { x, y } of cut.across) expect(Math.hypot(x, y)).toBeCloseTo(1);
  }
}
const conflictsIn = (design: Design): number =>
  traceDesign(design).reduce((sum, { conflicts }) => sum + conflicts.length, 0);

describe.each(DESIGNS)('%s as paper', (name) => {
  const design = openExact(name);
  const [paper, traced] = [paperIn(design), stripsIn(design)];

  test('has the slits of the cutting templates', () => {
    expect(paper).toHaveLength(traced.length);
    paper.forEach((strip, i) => {
      expect(isCutAs(design, strip, defined(traced[i], 'strip')), `strip ${i}`).toBe(true);
    });
  });

  test('goes over and under in turn, and each slit has one that it goes into', () => {
    for (const { nodes } of paper.flatMap(runsOf)) {
      const levels = nodes.flatMap(({ cut }) => (cut ? [cut.over] : []));
      levels.slice(1).forEach((over, i) => {
        expect(over).toBe(!levels[i]);
      });
    }
    expectPartners(paper, conflictsIn(design));
  });
});

test.each(['gallery/festival_colored', 'starter/hexagons', 'gallery/garden'])(
  'in %s, the strip that is cut from below is the one on top in Strips',
  (name) => {
    const design = openExact(name);
    const view = stripViewOf(design);
    for (const { nodes, ref } of paperIn(design)) {
      for (const { x, y, cut } of nodes) {
        if (!cut) continue;
        const onTop = stripAt(view, point(x, y), 0);
        expect(onTop?.ref.group === ref.group && onTop.ref.strip === ref.strip).toBe(cut.over);
      }
    }
  },
);

test('linked edges that are apart leave the paper apart, and nothing else', () => {
  for (const name of ['gallery/garden', 'gallery/festival_colored', 'starter/hexagons']) {
    const [design, net] = [openExact(name), asOtherNet(openExact(name))];
    const [whole, apart] = [paperIn(design), paperIn(net)];
    const total = (paper: readonly PaperStrip[]) => paper.reduce((sum, strip) => sum + lengthOf(strip), 0);
    expect(total(apart)).toBeCloseTo(total(whole), 0);
    const jumps = apart.flatMap((strip) => runsOf(strip).slice(1));
    expect(jumps.length).toBeGreaterThan(0);
    // The halves are 1700 px apart. No paper goes over there.
    for (const { nodes } of apart.flatMap(runsOf)) {
      nodes.slice(1).forEach((node, i) => {
        expect(distance(node, defined(nodes[i], 'node'))).toBeLessThan(1000);
      });
    }
    apart.forEach((strip, i) => {
      expect(isCutAs(net, strip, defined(stripsIn(net)[i], 'strip')), `${name} strip ${i}`).toBe(true);
    });
  }
});

test('any strips are sound', async () => {
  await fc.assert(
    fc.property(randomDesign, ({ design }) => {
      const paper = paperIn(design);
      expect(paper).toHaveLength(stripsIn(design).length);
      expectPartners(paper, conflictsIn(design));
      for (const { nodes } of paper.flatMap(runsOf)) {
        for (const { x, y } of nodes) expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
        nodes.slice(1).forEach((node, i) => {
          expect(distance(node, defined(nodes[i], 'node'))).toBeGreaterThan(0);
        });
      }
      expect(slitFor(paper, 0.42)).toBeGreaterThan(0);
    }),
    { numRuns: 300 },
  );
});

test('is as high as it is cut, in the size of the canvas', () => {
  // One px on the canvas is 1.2 on the sheet, and so is one of the height.
  expect(paperHeight({ stripHeight: 36, widthFactor: 1.2 })).toBeCloseTo(30);
});

test('the extension makes only the ends longer that end behind a crossing', () => {
  const design = openExact('gallery/festival');
  const longer = mustRun(design, { kind: 'setSettings', settings: { extension: 0.8 } }, idSource());
  const none = mustRun(design, { kind: 'setSettings', settings: { extension: 0 } }, idSource());
  paperIn(longer).forEach((strip, i) => {
    const { extended } = defined(stripsIn(longer)[i], 'strip');
    expect(strip.tips).toEqual(extended);
    const without = lengthOf(defined(paperIn(none)[i], 'strip'));
    expect(lengthOf(strip) - without).toBeCloseTo(
      0.8 * EDGE_UNIT * (Number(extended.start) + Number(extended.end)),
    );
  });
});

describe('the width of all slits', () => {
  /** Two strips that cross in the middle, at this angle. */
  const crossing = (degrees: number, distanceToNext = 100): readonly PaperStrip[] => {
    const turned = (degrees * Math.PI) / 180;
    const strip = (x: number, y: number, over: boolean, across: Place): PaperStrip => ({
      closed: false,
      tips: { start: false, end: false },
      ref: { group: groupId('a'), strip: stripIndex(over ? 0 : 1) },
      nodes: [-1, 0, 1].map((side) => ({
        x: side * distanceToNext * x,
        y: side * distanceToNext * y,
        jumps: false,
        cut: side === 0 ? { over, across: [across, { x: -across.x, y: -across.y }] } : null,
      })),
    });
    const [a, b] = [
      { x: 1, y: 0 },
      { x: Math.cos(turned), y: Math.sin(turned) },
    ];
    return [strip(a.x, a.y, true, b), strip(b.x, b.y, false, a)];
  };

  /** How far the paper of a strip reaches along the other one while it goes through it, from the corners of the place where both are. */
  function takenUp(degrees: number, thickness: number): number {
    const [cos, sin] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
    // The other strip lies along (1, 0). So a corner is where y and the distance to this strip are half a thickness, to either side.
    const corners = [-1, 1].flatMap((up) =>
      [-1, 1].map((beside) => ((up * thickness) / 2) * (cos / sin) + (beside * thickness) / (2 * sin)),
    );
    return Math.max(...corners) - Math.min(...corners);
  }

  test.each([90, 72, 60, 45, 30, 15])('has room for a strip that crosses at %i°, but not much', (degrees) => {
    const share = slitFor(crossing(degrees), 0.42) / takenUp(degrees, 0.42);
    expect(share).toBeGreaterThan(1.01);
    expect(share).toBeLessThan(1.1);
  });

  test('is that of the flattest crossing of a design', () => {
    const both = slitFor([...crossing(90), ...crossing(30)], 0.42);
    expect(both).toBe(slitFor(crossing(30), 0.42));
    expect(both).toBeGreaterThan(slitFor(crossing(90), 0.42));
  });

  test('of a loop doesn’t depend on where its list begins', () => {
    // A square whose first and last slits are 6 px apart, over a corner. Everything crosses it so flatly that this is the limit.
    const slit = {
      over: true,
      across: [
        { x: Math.cos(0.1), y: Math.sin(0.1) },
        { x: Math.sin(0.1), y: Math.cos(0.1) },
      ],
    };
    const node = (x: number, y: number, cut: Node['cut'] = null): Node => ({ x, y, cut, jumps: false });
    const nodes = [
      node(0, 0),
      node(3, 0, slit),
      node(100, 0),
      node(100, 100),
      node(0, 100),
      node(0, 3, slit),
    ];
    const loop = (from: number): PaperStrip => ({
      closed: true,
      tips: { start: false, end: false },
      ref: { group: groupId('a'), strip: stripIndex(0) },
      nodes: [...nodes.slice(from), ...nodes.slice(0, from)],
    });
    for (const from of nodes.keys()) expect(slitFor([loop(from)], 0.42)).toBeCloseTo(6 / 3, 9);
  });

  test('never cuts the paper in two between one slit and the next', () => {
    for (const name of DESIGNS) {
      const paper = paperIn(openExact(name));
      const slit = slitFor(paper, 0.42);
      for (const run of paper.flatMap(runsOf)) {
        const { slits } = placesAlong(run);
        slits.slice(1).forEach((along, i) => {
          expect(along - defined(slits[i], 'slit'), name).toBeGreaterThan(2 * slit);
        });
      }
    }
  });
});

test('a loop starts where it is straight, so that nothing special is at its seam', () => {
  const loops = DESIGNS.flatMap((name) => paperIn(openExact(name))).filter(({ closed }) => closed);
  expect(loops.length).toBeGreaterThan(50);
  for (const loop of loops) {
    const nodes = inSpace(loop);
    const [first, second, last, before] = [nodes[0], nodes[1], nodes.at(-1), nodes.at(-2)];
    if (!first || !second || !last || !before) throw new Error('Too short');
    expect(first).toEqual(last);
    expect(first.cut).toBeNull();
    expect(distance({ ...first, jumps: false }, { ...second, jumps: false })).toBeGreaterThan(0.5);
    const cross = (second.x - first.x) * (first.y - before.y) - (second.y - first.y) * (first.x - before.x);
    expect(cross).toBeCloseTo(0, 5);
  }
});
