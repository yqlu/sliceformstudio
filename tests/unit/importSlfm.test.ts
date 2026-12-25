import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { apply } from '../../src/core/geometry/space.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { edgeLengthOf, shapeEdges, shapeVertices } from '../../src/core/model/shape.ts';
import { validateDesign } from '../../src/core/model/validate.ts';
import { edgeEnds } from '../../src/core/pattern/strand.ts';
import { importSlfm } from '../../src/core/slfm/importSlfm.ts';
import {
  expectAffine,
  expectNear,
  expectPoint,
  expectSame,
  expectStrand,
  idSource,
  openCorpus,
} from '../support/compare.ts';
import { DESIGNS, recordedDesign } from '../support/recordings.ts';

// Opening a painted design renumbers its strands with generateStrands, which is still a stub.
const PAINTED = ['extra/altair_colored', 'extra/bourgoin_colored'];

describe.each(DESIGNS.filter((name) => !PAINTED.includes(name)))('%s', (name) => {
  const { design, storedStrands } = openCorpus(name);
  const recorded = recordedDesign(name);

  test('is a valid design', () => {
    expect(validateDesign(design)).toEqual([]);
  });

  test('has the recorded palette, with the same strands and crossings', () => {
    expect(design.palette).toHaveLength(recorded.palette.length);
    recorded.palette.forEach((tile, i) => {
      const def = defined(design.palette[i], 'definition');
      const edges = shapeEdges(def.shape);
      tile.vertices.forEach(([x, y], v) => {
        expectPoint(defined(shapeVertices(def.shape)[v], 'vertex'), [x, y], 1e-6, `tile ${i} vertex ${v}`);
      });
      tile.edgeLengths.forEach((length, e) => {
        expectNear(edgeLengthOf(defined(edges[e], 'edge')), length, 2e-6, `tile ${i} edge ${e}`);
      });
      const strands = defined(storedStrands.get(def.id), 'stored strands');
      expect(strands).toHaveLength(tile.stored.length);
      tile.stored.forEach((strand, s) => {
        expectStrand(defined(strands[s], 'strand'), strand, edges.length, `tile ${i} strand ${s}`);
      });
      const onEdges = edgeEnds(strands, edges.length).map((ends) =>
        ends.map((end) => [end.strand, end.atStart]),
      );
      expect(onEdges).toEqual(
        tile.storedInterface.map((ends) => ends.map((end) => [end.strand, end.atStart])),
      );
    });
  });

  test('has the recorded groups and joins', () => {
    const index = indexDesign(design);
    expect(design.groups).toHaveLength(recorded.groups.length);
    recorded.groups.forEach((wanted, g) => {
      const group = defined(design.groups[g], 'group');
      const tiles = index.tiles(group.id);
      expectAffine(group.toCanvas, wanted.transform, 1e-6, `group ${g}`);
      expect(tiles).toHaveLength(wanted.tiles.length);
      wanted.tiles.forEach((tile, t) => {
        const mine = defined(tiles[t], 'tile');
        expectAffine(mine.toGroup, tile.transform, 1e-6, `tile ${t}`);
        expectSame(
          mine.def.id,
          design.palette[recorded.palette.findIndex((p) => p.polygonID === tile.polygonID)]?.id,
          `tile ${t}`,
        );
      });
      const joins = index.joins(group.id).map(({ a, b, planar }) => {
        const ends = [a, b].map((edge) => [index.tile(edge.tile).position, edge.edge]);
        return JSON.stringify([
          ends.sort((x, y) => Number(x[0]) - Number(y[0]) || Number(x[1]) - Number(y[1])),
          planar,
        ]);
      });
      expect(joins.sort()).toEqual(
        wanted.joins.map(({ a, b, planar }) => JSON.stringify([[a, b], planar])).sort(),
      );
    });
  });

  test('has the recorded crop points, settings and view', () => {
    const index = indexDesign(design);
    const at = design.crop.points.map((point) => {
      const tile = index.tile(point.kind === 'edgeMidpoint' ? point.edge.tile : point.tile);
      const local =
        point.kind === 'center'
          ? { x: 0, y: 0 }
          : point.kind === 'vertex'
            ? defined(shapeVertices(tile.def.shape)[point.vertex], 'vertex')
            : (() => {
                const [a, b] = defined(shapeEdges(tile.def.shape)[point.edge.edge], 'edge');
                return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
              })();
      return apply(index.toCanvas(tile), local);
    });
    expect(design.crop.enabled).toBe(recorded.crop.enabled);
    // The legacy app lists a corner once for each tile that has it there.
    for (const { at: wanted } of recorded.crop.points) {
      expect(at.some((p) => Math.hypot(p.x - wanted[0], p.y - wanted[1]) < 1e-3)).toBe(true);
    }
    for (const p of at) {
      expect(recorded.crop.points.some(({ at: w }) => Math.hypot(p.x - w[0], p.y - w[1]) < 1e-3)).toBe(true);
    }
    expect(design.settings).toEqual(recorded.settings);
    expectAffine(design.view, recorded.canvasTransform, 1e-6, 'view');
  });
});

test('refuses files it cannot read, without throwing', () => {
  const open = (text: string) => importSlfm(text, idSource());
  expect(open('{')).toEqual({ ok: false, error: { kind: 'notJson' } });
  expect(open('[]')).toEqual({ ok: false, error: { kind: 'unsupportedVersion', version: undefined } });
  expect(open('{"version":0.1}')).toEqual({ ok: false, error: { kind: 'unsupportedVersion', version: 0.1 } });
  expect(open('{"version":0.3}')).toMatchObject({ ok: false, error: { kind: 'malformed' } });
});
