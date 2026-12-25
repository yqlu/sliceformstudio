// Painted designs are edited at random, with the commands of the editor. See docs/paint-rules.md.
import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { defined, degrees, type HexColor, hexColor } from '../../src/core/brand.ts';
import type { Command } from '../../src/core/commands/command.ts';
import { cropSpots } from '../../src/core/crop/crop.ts';
import { identity } from '../../src/core/geometry/space.ts';
import type { Design } from '../../src/core/model/design.ts';
import { allTiles, indexDesign } from '../../src/core/model/designIndex.ts';
import type { Motif } from '../../src/core/model/tile.ts';
import { settleColors } from '../../src/core/trace/settleColors.ts';
import { writeDesign } from '../../src/editor/files/writeDesign.ts';
import { run } from '../support/commands.ts';
import { idSource, openExact } from '../support/compare.ts';
import { clickStrip, colorsByStrand, shownStrips, strandName } from '../support/paint.ts';

const DESIGNS = new Map(
  ['starter/848', 'starter/57', 'starter/hexagons', 'starter/squares', 'gallery/foliage'].map((name) => [
    name,
    openExact(name),
  ]),
);
const COLORS = ['#F44336', '#2196F3', '#4CAF50'].map((hex) => defined(hexColor(hex), 'color'));
const MOTIFS: readonly Motif[] = [
  { kind: 'star', angle: degrees(60), depth: 1 },
  { kind: 'star', angle: degrees(72), depth: 2 },
  { kind: 'rosette', angle: degrees(50), depth: 2 },
  { kind: 'hankin', angle: degrees(55), offset: 0.1 },
  { kind: 'none' },
];

type Kind = 'paint' | 'break' | 'rejoin' | 'motif' | 'crop' | 'uncrop' | 'delete' | 'copy';
interface Edit {
  readonly kind: Kind;
  /** For choosing among what is there. */
  readonly pick: number;
  readonly other: number;
}
const edits = (...kinds: readonly Kind[]) =>
  fc.array(fc.record({ kind: fc.constantFrom(...kinds), pick: fc.nat(1e6), other: fc.nat(1e6) }), {
    minLength: 12,
    maxLength: 24,
  });
const ALL = edits('paint', 'paint', 'paint', 'break', 'rejoin', 'motif', 'crop', 'uncrop', 'delete', 'copy');

const byName = <T>(items: readonly T[], name: (item: T) => string): readonly T[] =>
  items.toSorted((a, b) => (name(a) < name(b) ? -1 : 1));
const chosen = <T>(items: readonly T[], n: number): T | undefined => items[n % items.length];

/** Chooses by ids, so that the order in memory makes no difference. */
class Session {
  design: Design;
  readonly #newId = idSource('new');
  /** The last join that was broken. */
  #broken: Extract<Command, { kind: 'joinEdges' }> | null = null;
  constructor(design: Design) {
    this.design = design;
  }

  /** Returns whether it was possible. */
  do(edit: Edit): boolean {
    if (edit.kind === 'paint') return this.#paint(edit);
    const command = this.#command(edit);
    const result = command && run(this.design, command, this.#newId);
    if (!result?.ok) return false;
    this.design = result.value;
    return true;
  }

  #paint({ pick, other }: Edit): boolean {
    const nameOf = (strip: ReturnType<typeof shownStrips>[number]) =>
      strip.strands.map(({ tile, strand, part }) => `${strandName(tile, strand)} ${part ?? ''}`).sort()[0] ??
      '';
    const strip = chosen(byName(shownStrips(this.design), nameOf), pick);
    if (!strip) return false;
    const color: HexColor | null = COLORS[other % (COLORS.length + 1)] ?? null;
    this.design = clickStrip(this.design, strip, color, this.#newId);
    return true;
  }

  #command({ kind, pick, other }: Edit): Command | null {
    const index = indexDesign(this.design);
    const tile = chosen(
      byName(allTiles(index), ({ id }) => id),
      pick,
    );
    if (!tile) return null;
    switch (kind) {
      case 'break': {
        const joins = index
          .joins(tile.group.id)
          .filter(({ a, b }) => a.tile === tile.id || b.tile === tile.id);
        const edges = joins.map(({ a, b }) => (a.tile === tile.id ? { a, b } : { a: b, b: a }));
        const join = chosen(
          byName(edges, ({ a }) => `${a.edge}`),
          other,
        );
        if (!join) return null;
        this.#broken = { kind: 'joinEdges', fixed: join.a, moving: join.b, planar: true };
        return { kind: 'breakEdge', edge: join.a };
      }
      case 'rejoin':
        return this.#broken;
      case 'motif':
        return {
          kind: 'setMotifs',
          motifs: [{ def: tile.def.id, motif: defined(chosen(MOTIFS, other), 'motif') }],
        };
      case 'crop': {
        const text = (point: unknown) => JSON.stringify(point);
        // Where tiles meet, one place has several names.
        const spots = cropSpots(index).flatMap(({ points }) => byName(points, text).slice(0, 1));
        const sorted = byName(spots, text);
        const points = [pick, other, pick + other, 3 * pick + 1].flatMap((n) => chosen(sorted, n) ?? []);
        return { kind: 'setCrop', crop: { enabled: true, points: [...new Set(points)] } };
      }
      case 'uncrop':
        return { kind: 'setCrop', crop: { enabled: false, points: [] } };
      case 'delete':
        // Otherwise most sessions would soon have nothing left to paint.
        return this.design.groups.length > 1 ? { kind: 'deleteGroup', group: tile.group.id } : null;
      case 'copy':
        return { kind: 'copyGroup', group: tile.group.id };
      default:
        throw new Error(`Unexpected edit ${kind}`);
    }
  }
}

/** The same design with everything in it listed the other way round. */
const reordered = (design: Design): Design => ({
  ...design,
  palette: design.palette.toReversed(),
  groups: design.groups.toReversed().map((group) =>
    group.kind === 'exact'
      ? { ...group, tiles: group.tiles.toReversed() }
      : {
          ...group,
          tiles: group.tiles.toReversed(),
          planarJoins: group.planarJoins.map(({ a, b }) => ({ a: b, b: a })).toReversed(),
        },
  ),
});

const anyDesign = fc.constantFrom(...DESIGNS.keys());
const start = (name: string): Design => ({
  ...defined(DESIGNS.get(name), 'design'),
  crop: { enabled: false, points: [] },
});
const SEED = { seed: 20170701, numRuns: 100 };

test('each strip has one color after every edit, and the design comes back the same from a file', async () => {
  const seen = { painted: 0, cropped: 0 };
  await fc.assert(
    fc.property(anyDesign, ALL, (name, steps) => {
      const session = new Session(start(name));
      for (const step of steps) {
        session.do(step);
        const { design } = session;
        // Nothing is left to settle, so all that is written down is what is shown.
        expect(settleColors(design)).toBe(design);
        const colors = colorsByStrand(design);
        for (const { strands, color } of shownStrips(design)) {
          if (design.crop.enabled) {
            seen.cropped++;
            continue;
          }
          if (color) seen.painted++;
          for (const { tile, strand } of strands) {
            expect(colors.get(strandName(tile, strand)) ?? []).toEqual(color ? [color] : []);
          }
        }
      }
      expect(writeDesign(session.design, identity()).isSound).toBe(true);
    }),
    SEED,
  );
  expect(seen.painted).toBeGreaterThan(500);
  expect(seen.cropped).toBeGreaterThan(500);
});

test('the same steps give the same colors, whatever the order in memory', async () => {
  let compared = 0;
  // The tiles of a copy get their ids in the order in memory, so they can't be compared.
  const steps = edits('paint', 'paint', 'paint', 'break', 'rejoin', 'motif', 'crop', 'uncrop', 'delete');
  await fc.assert(
    fc.property(anyDesign, steps, (name, all) => {
      const [one, other] = [new Session(start(name)), new Session(reordered(start(name)))];
      for (const step of all) {
        expect(other.do(step)).toBe(one.do(step));
        const [colors, others] = [colorsByStrand(one.design), colorsByStrand(other.design)];
        expect(new Map([...others].sort())).toEqual(new Map([...colors].sort()));
        compared += colors.size;
      }
    }),
    SEED,
  );
  expect(compared).toBeGreaterThan(5000);
});

test('breaking an edge changes no color, and nor does joining it again right away', async () => {
  let broken = 0;
  await fc.assert(
    fc.property(anyDesign, edits('paint', 'paint', 'motif', 'break'), (name, steps) => {
      const session = new Session(start(name));
      for (const step of steps) {
        const before = colorsByStrand(session.design);
        if (!session.do(step) || step.kind !== 'break') continue;
        const sorted = (colors: typeof before) => [...colors].sort();
        expect(sorted(colorsByStrand(session.design))).toEqual(sorted(before));
        if (session.do({ ...step, kind: 'rejoin' })) broken++;
        expect(sorted(colorsByStrand(session.design))).toEqual(sorted(before));
      }
    }),
    SEED,
  );
  expect(broken).toBeGreaterThan(50);
});
