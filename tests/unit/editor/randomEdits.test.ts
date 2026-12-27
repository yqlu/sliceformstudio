// Random edits that mix links, crops, inferred tiles and paint, with undo, saving and opening in between.
import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { colorGroupId, defined, degrees, edgeIndex, type GroupId } from '../../../src/core/brand.ts';
import type { Command } from '../../../src/core/commands/command.ts';
import { areEquallyLong } from '../../../src/core/commands/edges.ts';
import { seamFor } from '../../../src/core/commands/seam.ts';
import { cropOf } from '../../../src/core/crop/crop.ts';
import { cropSpots } from '../../../src/core/crop/cropSpots.ts';
import { fill, gapsLike } from '../../../src/core/gap/filler.ts';
import { gapsIn } from '../../../src/core/gap/gaps.ts';
import { compose, rotation, translation } from '../../../src/core/geometry/space.ts';
import type { Design, EdgeRef } from '../../../src/core/model/design.ts';
import { allTiles, type DesignIndex, edgeOf, indexDesign } from '../../../src/core/model/designIndex.ts';
import { sameData } from '../../../src/core/model/sameData.ts';
import { shapeEdges } from '../../../src/core/model/shape.ts';
import { isDrawn, type Motif } from '../../../src/core/model/tile.ts';
import { validateDesign } from '../../../src/core/model/validate.ts';
import { strandsInside } from '../../../src/core/pattern/inside.ts';
import { strandsIn } from '../../../src/core/pattern/strandsIn.ts';
import { cutTemplate } from '../../../src/core/trace/cutTemplate.ts';
import { outlineStrips } from '../../../src/core/trace/outline.ts';
import { paintStrip } from '../../../src/core/trace/paint.ts';
import { settleColors } from '../../../src/core/trace/settleColors.ts';
import { traceDesign } from '../../../src/core/trace/traceDesign.ts';
import { createEditorStore } from '../../../src/editor/store/createEditorStore.ts';
import { idSource, openExact } from '../../support/compare.ts';
import { withGaps } from '../../support/gaps.ts';
import { BLUE, RED, shownStrips } from '../../support/paint.ts';
import { expectSameAfterSaving } from '../../support/savedFile.ts';
import { stripsByPlace } from '../../support/surfaces.ts';
import { expectEveryStrandOnce } from '../../support/trace.ts';

const STARTS = [
  'starter/squares',
  'starter/girih',
  'starter/812filler',
  'gallery/festival_colored',
  'gallery/whirlpool_colored',
  'old/5star_infer_v02',
  'old/decagons_infer_v02',
  'old/cylinder_v02',
  'old/labyrinth_two_groups',
];
/** Tiles don't often come to lie around a gap by chance. */
const WITH_GAPS = ['starter/girih', 'starter/812filler', 'old/decagons_infer_v02'];
const designs = new Map([
  ...STARTS.map((name) => [name, settleColors(openExact(name))] as const),
  ...WITH_GAPS.map((name) => [`${name} with gaps`, settleColors(withGaps(openExact(name), 4))] as const),
]);

const KINDS = [
  ...['add', 'join', 'join', 'link', 'link', 'break', 'break', 'unlink', 'copy', 'delete', 'move'],
  ...['fill', 'fill', 'seam', 'seam'],
  ...['crop', 'cropSwitch', 'infer', 'motif', 'paint', 'paint', 'undo', 'undo', 'redo', 'reopen'],
] as const;
interface Edit {
  readonly kind: (typeof KINDS)[number];
  readonly n: readonly number[];
}
const edit: fc.Arbitrary<Edit> = fc.record({
  kind: fc.constantFrom(...KINDS),
  n: fc.array(fc.nat(1e6), { minLength: 5, maxLength: 5 }),
});
const pick = <T>(items: readonly T[], n = 0): T | undefined => items[n % Math.max(1, items.length)];

/** The command for an edit. null if there is nothing that it could be done to. */
function commandFor(
  design: Design,
  { kind, n: [p = 0, q = 0, r = 0, s = 0, t = 0] }: Edit,
): Command | readonly Command[] | null {
  const index = indexDesign(design);
  const group = pick(design.groups, p);
  const def = pick(design.palette, p);
  const edges = allTiles(index).flatMap(({ id, def: { shape } }) =>
    shapeEdges(shape).map((_, i, { length }): EdgeRef => ({ tile: id, edge: edgeIndex(i, length) })),
  );
  const free = edges.filter((edge) => !index.partner(edge));
  const fixed = pick(free, p);
  const fits = (edge: EdgeRef) =>
    fixed !== undefined && areEquallyLong(edgeOf(index, edge), edgeOf(index, fixed));
  const groupOf = ({ tile }: EdgeRef) => index.tile(tile).group;
  switch (kind) {
    case 'add': {
      const edge = def && edgeIndex(q, shapeEdges(def.shape).length);
      return fixed && def && edge !== undefined
        ? { kind: 'joinEdges', fixed, moving: { def: def.id, edge } }
        : null;
    }
    case 'join': {
      const moving =
        fixed &&
        pick(
          free.filter((edge) => fits(edge) && groupOf(edge) !== groupOf(fixed)),
          q,
        );
      return moving ? { kind: 'joinEdges', fixed, moving } : null;
    }
    case 'link': {
      const other = pick(
        free.filter((edge) => fits(edge) && edge !== fixed),
        q,
      );
      return fixed && other ? { kind: 'linkEdges', link: { a: fixed, b: other } } : null;
    }
    case 'break': {
      const edge = pick(
        edges.filter((one) => index.partner(one)),
        p,
      );
      return edge ? { kind: 'breakEdge', edge } : null;
    }
    case 'fill': {
      const gap = pick(
        design.groups.flatMap(({ id }) => gapsIn(index, id)),
        p,
      );
      if (!gap) return null;
      const others = q % 2 ? gapsLike(index, gap).filter((other) => other !== gap) : [];
      // A number that no other filler gets, because two of them can be made in a row.
      return fill(index, [gap, ...others], () => `filler ${p} ${q} ${design.palette.length}`).commands;
    }
    case 'seam': {
      const joins = group ? index.joins(group.id) : [];
      const count = 1 + (t % 3);
      const edges = [q, r, s].slice(0, count).flatMap((k) => pick(joins, k)?.a ?? []);
      const tiles = [q, r, s]
        .slice(0, count)
        .flatMap((k) => pick(group ? index.tiles(group.id) : [], k)?.id ?? []);
      const shape = pick([undefined, 'loop', 'across'] as const, r);
      const seam = seamFor(index, s % 2 ? { kind: 'around', tiles } : { kind: 'along', edges, shape });
      return seam && { kind: 'breakSeam', edges: seam.joins.map(({ a }) => a) };
    }
    case 'unlink': {
      const link = pick(design.links, p);
      return link ? { kind: 'breakEdge', edge: link.b } : null;
    }
    case 'copy':
      return group && design.groups.length < 6 ? { kind: 'copyGroup', group: group.id } : null;
    case 'delete':
      return group && design.groups.length > 1 ? { kind: 'deleteGroup', group: group.id } : null;
    case 'move': {
      const by = compose(translation<'canvas'>(q % 700, r % 700), rotation<'canvas'>(s % 6));
      return group
        ? { kind: 'transformGroup', group: group.id, toCanvas: compose(by, group.toCanvas) }
        : null;
    }
    case 'crop': {
      if (!group) return null;
      const spots = cropSpots(index, group.id);
      const corners = [q, r, s, t, q + r].flatMap((k) => pick(spots, k)?.at ?? []);
      return { kind: 'setCrop', group: group.id, crop: q % 5 === 0 ? null : { corners, isOn: true } };
    }
    case 'cropSwitch': {
      const cropped = pick(
        design.groups.filter(({ crop }) => crop),
        p,
      );
      if (!cropped?.crop) return null;
      const crop = { ...cropped.crop, isOn: !cropped.crop.isOn };
      return { kind: 'setCrop', group: cropped.id, crop };
    }
    case 'infer':
    case 'motif': {
      const motif: Motif =
        kind === 'infer' ? { kind: 'infer' } : { kind: 'hankin', angle: degrees(50 + (q % 25)), offset: 0 };
      return def ? { kind: 'setMotifs', motifs: [{ def: def.id, motif }] } : null;
    }
    case 'paint': {
      const strip = pick(shownStrips(design), p);
      if (!strip) return null;
      const ref = { group: strip.group.group, strip: strip.strip.index };
      const color = pick([RED, BLUE, null], q) ?? null;
      return { kind: 'setColors', colors: paintStrip(design.colors, traceDesign(design), ref, { color }) };
    }
    case 'undo':
    case 'redo':
    case 'reopen':
      return null;
  }
}

/** The groups that a command names. All that is linked to one of them can change with it. */
function namedBy(index: DesignIndex, command: Command): ReadonlySet<GroupId> {
  const at = (...edges: readonly EdgeRef[]) => edges.map(({ tile }) => index.tile(tile).group.id);
  switch (command.kind) {
    case 'joinEdges':
      return new Set(at(command.fixed, ...('tile' in command.moving ? [command.moving] : [])));
    case 'linkEdges':
      return new Set(at(command.link.a, command.link.b));
    case 'breakEdge': {
      const partner = defined(index.partner(command.edge), 'partner').edge;
      return new Set(at(command.edge, partner));
    }
    case 'breakSeam':
      return new Set(at(...command.edges));
    case 'deleteGroup':
    case 'setCrop':
      return new Set([command.group]);
    default:
      return new Set();
  }
}

/** What there is to see of each surface: its strips by their strands, over and under, lengths and colors. */
function looks(design: Design): ReadonlyMap<string, unknown> {
  const all = shownStrips(design);
  return new Map(
    indexDesign(design).surfaces.map(({ groups }) => [
      [...groups].sort().join(' '),
      all
        .filter(({ group }) => group.group === groups[0])
        .map(({ strip, strands, color }) => [strands, strip.startsOver, strip.lengths, color]),
    ]),
  );
}

function expectSound(design: Design): void {
  expect(validateDesign(design)).toEqual([]);
  const index = indexDesign(design);
  for (const group of design.groups) {
    expect(cropOf(group) !== null && index.links(group.id).length > 0).toBe(false);
  }
  const strands = strandsIn(index);
  for (const { id, def } of allTiles(index)) {
    if (isDrawn(def)) continue;
    const { strands: own, whyEmpty } = strands.of(id);
    expect(own.length > 0).toBe(whyEmpty === null);
    expect(strandsInside(def.shape, own)).toBe(true);
  }
  for (const group of traceDesign(design)) {
    expectEveryStrandOnce(group, true);
  }
  // Every strip has one color, and nothing is left to decide.
  expect(settleColors(design)).toBe(design);
}

/** With ids that can't be taken for the colors themselves. */
const withOtherIds = (design: Design): Design => ({
  ...design,
  colors: design.colors.map((color, i) => ({ ...color, id: colorGroupId(`own ${i}`) })),
});

test('nothing breaks, an edit changes only what it is about, and undo and files bring everything back', async () => {
  const done = new Map<string, number>();
  const states = new Map<string, number>();
  const count = (counts: Map<string, number>, name: string) => counts.set(name, (counts.get(name) ?? 0) + 1);
  await fc.assert(
    fc.property(
      fc.constantFrom(...designs.keys()),
      fc.array(edit, { minLength: 8, maxLength: 16 }),
      (name, edits) => {
        const store = createEditorStore(idSource('new'));
        const now = store.getState;
        now().open(defined(designs.get(name), 'design'), name);
        for (const next of edits) {
          const before = now().design;
          if (next.kind === 'undo' || next.kind === 'redo') {
            const [from, to] = next.kind === 'undo' ? [now().past.at(-1), 'redo'] : [now().future[0], 'undo'];
            now()[next.kind]();
            expect(now().design).toBe(from ?? before);
            if (from) {
              now()[to as 'undo' | 'redo']();
              expect(now().design).toBe(before);
              now()[next.kind]();
              count(done, next.kind);
            }
            continue;
          }
          if (next.kind === 'reopen') {
            const strips = stripsByPlace(before);
            now().open(expectSameAfterSaving(withOtherIds(before)), name);
            expect(stripsByPlace(now().design)).toEqual(strips);
            for (const group of traceDesign(before)) {
              expect(outlineStrips(before, group)).toHaveLength(group.strips.length);
              const lengths = group.strips.map((strip) => strip.lengths);
              expect(cutTemplate(lengths, before.settings).length).toBeGreaterThanOrEqual(lengths.length);
            }
            count(done, next.kind);
            continue;
          }
          const made = commandFor(before, next);
          if (!made) continue;
          const commands = 'kind' in made ? [made] : made;
          const command = defined(commands.at(-1), 'command');
          const seen = looks(before);
          const result = now().run(commands);
          const outcome = `${next.kind} ${result.ok ? 'done' : result.error.kind}`;
          count(done, outcome);
          const { design } = now();
          if (!result.ok) {
            expect(design).toBe(before);
            continue;
          }
          expectSound(design);
          const inferred = design.palette.some((def) => !isDrawn(def));
          const has = { links: design.links.length > 0, crop: design.groups.some(cropOf), inferred };
          const painted = design.colors.length > 0;
          const parts = Object.entries({ ...has, painted }).flatMap(([part, isThere]) =>
            isThere ? [part] : [],
          );
          count(states, parts.join(' '));

          const after = looks(design);
          const named = namedBy(indexDesign(before), command);
          if (command.kind !== 'setMotifs' && command.kind !== 'setColors') {
            for (const [groups, look] of seen) {
              if (groups.split(' ').some((group) => named.has(group as GroupId))) continue;
              // toEqual takes ten times as long for so much data.
              expect(sameData(after.get(groups), look), `${outcome} changes another surface`).toBe(true);
            }
          }
          if (command.kind === 'copyGroup') {
            const [copy, ...more] = [...after].filter(([groups]) => !seen.has(groups));
            expect(more).toEqual([]);
            const original = defined(
              [...after].find(([groups]) => groups.split(' ').includes(command.group)),
              'original',
            );
            const plain = ([, look]: readonly [string, unknown]) =>
              (look as readonly (readonly unknown[])[]).map(([, over, lengths, color]) => [
                over,
                lengths,
                color,
              ]);
            // Which group comes first can be another one, and then strips have other numbers.
            const sorted = (look: ReturnType<typeof plain>) => look.map((one) => JSON.stringify(one)).sort();
            expect(plain(defined(copy, 'copy'))).toHaveLength(plain(original).length);
            if (indexDesign(before).links(command.group).length === 0) {
              expect(sorted(plain(defined(copy, 'copy')))).toEqual(sorted(plain(original)));
            }
          }
        }
      },
    ),
    { seed: 20170708, numRuns: 50, endOnFailure: true },
  );
  const timesWith = (...parts: readonly string[]) =>
    [...states].reduce(
      (sum, [has, times]) => sum + (parts.every((part) => has.split(' ').includes(part)) ? times : 0),
      0,
    );
  for (const pair of [
    ['links', 'inferred'],
    ['links', 'painted'],
    ['crop', 'inferred'],
    ['crop', 'painted'],
    ['inferred', 'painted'],
  ]) {
    expect(timesWith(...pair), pair.join(' and ')).toBeGreaterThan(20);
  }
  for (const outcome of [
    ...['undo', 'reopen', 'link croppedAndLinked', 'crop croppedAndLinked', 'copy done'],
    ...['fill done', 'seam done'],
  ]) {
    expect(done.get(outcome) ?? 0, outcome).toBeGreaterThan(2);
  }
}, 30_000);
