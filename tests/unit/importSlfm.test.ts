import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { apply, rotation } from '../../src/core/geometry/space.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { edgeLengthOf, shapeEdges, shapeVertices } from '../../src/core/model/shape.ts';
import { validateDesign } from '../../src/core/model/validate.ts';
import { placeStrands } from '../../src/core/pattern/place.ts';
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
  openText,
} from '../support/compare.ts';
import { corpusText, DESIGNS, recordedDesign } from '../support/recordings.ts';

describe.each(DESIGNS)('%s', (name) => {
  const { design, storedStrands } = openCorpus(name);
  const recorded = recordedDesign(name);

  test('is a valid design', () => {
    expect(validateDesign(design)).toEqual([]);
  });

  test('has the recorded palette, with the same strands and crossings', () => {
    // Definitions that a version 0.2 file only has on its placed tiles come after the recorded ones.
    expect(design.palette.length).toBeGreaterThanOrEqual(recorded.palette.length);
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
        const inPalette = recorded.palette.findIndex((p) => p.polygonID === tile.polygonID);
        if (inPalette >= 0) expectSame(mine.def.id, design.palette[inPalette]?.id, `tile ${t}`);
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

  test('keeps strands that only one placed tile has', () => {
    const index = indexDesign(design);
    const wanted = design.groups.map(
      (group, g) => recorded.inferred?.[g] ?? index.tiles(group.id).map(() => null),
    );
    design.groups.forEach((group, g) => {
      index.tiles(group.id).forEach(({ tile, def }, t) => {
        const strands = wanted[g]?.[t] ?? null;
        expect(tile.ownStrands !== undefined, `tile ${t} has its own strands`).toBe(Boolean(strands?.length));
        if (!strands || !tile.ownStrands) return;
        const placed = placeStrands(def.shape, tile.ownStrands);
        expect(placed).toHaveLength(strands.length);
        strands.forEach((strand, s) => {
          expectStrand(
            defined(placed[s], 'strand'),
            strand,
            shapeEdges(def.shape).length,
            `tile ${t} strand ${s}`,
          );
        });
      });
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

test('keeps how tiles are turned in the palette, which new copies take over', () => {
  let turned = 0;
  for (const name of DESIGNS) {
    const { design } = openCorpus(name);
    const file: { palette: { transform: number[][] }[] } = JSON.parse(corpusText(name));
    file.palette.forEach(({ transform: [x = [], y = []] }, i) => {
      const def = defined(design.palette[i], 'definition');
      if (def.turn !== undefined) turned++;
      const at = (row: number[], column: number) => defined(row[column], 'matrix');
      const wanted = [at(x, 0), at(y, 0), at(x, 1), at(y, 1), at(x, 2), at(y, 2)] as const;
      expectAffine(rotation(def.turn ?? 0), wanted, 1e-6, `${name} tile ${i}`);
    });
  }
  expect(turned).toBe(32);
});

test('reads how a template is drawn, not what its form says', () => {
  // In the recorded editor sessions a new template says mirrorNoCrop and is drawn like mirrorCrop. The other
  // mismatches are made up.
  const file = JSON.parse(corpusText('starter/squares'));
  const template = {
    startEdge: 0,
    patternDepth: 1,
    patternInterval: 1,
    startProportion: 0.5,
    endProportion: 0.5,
    edgesSpec: 'auto',
    applicableEdges: [],
    points: [],
  };
  const symmetry = (fields: object) => {
    const palette = [
      {
        ...file.palette[0],
        patternParams: { index: 5, param1: 0, param2: 0 },
        customTemplate: [{ ...template, ...fields }],
      },
    ];
    const { motif } = defined(openText(JSON.stringify({ ...file, palette })).design.palette[0], 'definition');
    return motif.kind === 'custom' ? motif.templates[0]?.symmetry : undefined;
  };
  const NEW_TEMPLATE = { symmetrySpec: 'mirrorNoCrop', isSymmetric: true, isCropped: true };
  expect(symmetry(NEW_TEMPLATE)).toBe('mirrorExtend');
  expect(symmetry({ ...NEW_TEMPLATE, isCropped: false })).toBe('mirrorTruncate');
  expect(symmetry({ symmetrySpec: 'mirrorCrop', isSymmetric: true, isCropped: false })).toBe(
    'mirrorTruncate',
  );
  expect(symmetry({ symmetrySpec: 'mirrorCrop', isSymmetric: false, isCropped: false })).toBe('none');
  expect(symmetry({ symmetrySpec: 'noMirror', isSymmetric: true, isCropped: true })).toBe('mirrorExtend');
  for (const [symmetrySpec, drawn] of [
    ['mirrorCrop', 'mirrorExtend'],
    ['mirrorNoCrop', 'mirrorTruncate'],
    ['noMirror', 'none'],
  ]) {
    expect(symmetry({ symmetrySpec })).toBe(drawn);
  }
});

test('refuses files it cannot read, without throwing', () => {
  const open = (text: string) => importSlfm(text, idSource());
  expect(open('{')).toEqual({ ok: false, error: { kind: 'notJson' } });
  expect(open('[]')).toEqual({ ok: false, error: { kind: 'unsupportedVersion', version: undefined } });
  expect(open('{"version":0.1}')).toEqual({ ok: false, error: { kind: 'unsupportedVersion', version: 0.1 } });
  expect(open('{"version":0.3}')).toMatchObject({ ok: false, error: { kind: 'malformed' } });
});

test('a crop that was switched off stays off, with its points', () => {
  const file = JSON.parse(corpusText('gallery/foliage'));
  const { crop } = openText(JSON.stringify(file)).design;
  expect(crop.enabled).toBe(true);
  expect(crop.points.length).toBeGreaterThan(2);
  const cropData = { ...file.cropData, cropMode: false };
  expect(openText(JSON.stringify({ ...file, cropData })).design.crop).toEqual({ ...crop, enabled: false });
});

test('opens a file whose group has lost its position', () => {
  const { design } = openCorpus('broken/lost_position_v02');
  expect(validateDesign(design)).toEqual([]);
  expect(design.palette).toHaveLength(4);
  expect(design.groups).toHaveLength(1);
  expect(design.groups[0]?.toCanvas).toEqual({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
});

test('says so when a file does not contain the shapes it uses', () => {
  const opened = importSlfm(corpusText('broken/missing_tile_definitions'), idSource());
  expect(opened).toEqual({ ok: false, error: { kind: 'missingTileDef' } });
});

test('takes shapes from placed tiles when a version 0.2 palette lacks them', () => {
  const { design } = openCorpus('old/irregular_v02');
  expect(design.palette.map((def) => shapeVertices(def.shape).length)).toEqual([7, 5, 5, 6, 8, 7, 4]);
  expect(design.groups).toHaveLength(10);
});
