import {
  colorGroupId,
  defined,
  degrees,
  edgeIndex,
  err,
  groupId,
  hexColor,
  ok,
  type Result,
  radians,
  type StrandIndex,
  strandIndex,
  type TileDefId,
  type TileId,
  tileDefId,
  tileId,
} from '../brand.ts';
import { cropRegion } from '../crop/crop.ts';
import { TOLERANCE } from '../geometry/numeric.ts';
import { type Affine, apply, compose, type Point, rotation, type Space } from '../geometry/space.ts';
import { alongEdge, direction, distance, midpoint, samePlace, scale, subtract } from '../geometry/vector.ts';
import { mergeSameColors } from '../model/colors.ts';
import {
  type ColorGroup,
  type CropPoint,
  DEFAULT_SETTINGS,
  type Design,
  type Join,
  type MeasuredGroup,
  type MeasuredTile,
  type StrandRef,
  type StripSettings,
} from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import { snapSettings } from '../model/settings.ts';
import { edgeLengthOf, shapeEdges, shapeVertices } from '../model/shape.ts';
import type {
  CustomTemplate,
  EdgePair,
  Motif,
  StrandSpec,
  TemplateSymmetry,
  TileDef,
  TileShape,
} from '../model/tile.ts';
import { edgePairs } from '../pattern/customTemplate.ts';
import { generateStrands } from '../pattern/generate.ts';
import { finishStrands, matchStrands, type Strand } from '../pattern/strand.ts';
import { type StrandTable, traceGroup } from '../trace/traceGroup.ts';
import { findPaintedPieces } from './paintedPieces.ts';
import {
  documentV02,
  documentV03,
  type LegacyDocument,
  type LegacyMatrix,
  type LegacyPlacement,
  type LegacyStrand,
  type LegacyTemplate,
  type LegacyTile,
  type LegacyTileId,
} from './schema.ts';

export type ImportError =
  | { readonly kind: 'notJson' }
  | { readonly kind: 'unsupportedVersion'; readonly version: unknown }
  /** A placed tile whose shape is nowhere in the file. Happened when a definition in use was deleted. */
  | { readonly kind: 'missingTileDef' }
  | { readonly kind: 'malformed'; readonly path: string };

export interface ImportedDesign {
  readonly design: Design;
  /** Strands exactly as the file stored them. Never part of Design, which only keeps the motif. */
  readonly storedStrands: StrandTable;
}

/** Oldest version whose files the app opens. */
const MIN_VERSION = 0.2;

/** Opens a file saved by the legacy app, version 0.2 or 0.3. */
export function importSlfm(text: string, newId: () => string): Result<ImportedDesign, ImportError> {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return err({ kind: 'notJson' });
  }
  const version = typeof json === 'object' && json !== null && 'version' in json ? json.version : undefined;
  if (typeof version !== 'number' || version < MIN_VERSION || version >= 1) {
    return err({ kind: 'unsupportedVersion', version });
  }
  const parsed = (version === 0.2 ? documentV02 : documentV03).safeParse(json);
  if (!parsed.success) {
    return err({ kind: 'malformed', path: parsed.error.issues[0]?.path.join('.') ?? '' });
  }
  return convert(parsed.data, newId);
}

function convert(file: LegacyDocument, newId: () => string): Result<ImportedDesign, ImportError> {
  const defs = new Map<LegacyTileId, TileDef>();
  const stored = new Map<TileDefId, readonly Strand[]>();
  const palette: TileDef[] = [];
  const addDef = (tile: LegacyTile, turn = 0): boolean => {
    if (!edgesExist(tile)) return false;
    const shape: TileShape = { kind: 'measured', vertices: tile.vertices.map(({ x, y }) => ({ x, y })) };
    const def: TileDef = {
      id: tileDefId(newId()),
      shape,
      motif: importMotif(tile, shape),
      ...(turn === 0 ? {} : { turn: radians(turn) }),
    };
    palette.push(def);
    // The first of several with one id counts, as in the legacy app.
    if (!defs.has(tile.polygonID)) defs.set(tile.polygonID, def);
    stored.set(def.id, importStrands(tile.patterns, shape));
    return true;
  };
  for (const [i, tile] of file.palette.entries()) {
    if (!addDef(tile, turnOf(tile))) return err({ kind: 'malformed', path: `palette.${i}.patterns` });
  }

  const groups: MeasuredGroup[] = [];
  // For each tile as the file numbers them, how its strands are numbered now.
  const renumbered = new Map<
    string,
    { readonly tile: TileId; readonly strand: (old: number) => StrandIndex | null }
  >();
  const generated = new Map<TileDefId, readonly Strand[]>();
  const generatedFor = (def: TileDef) => {
    const strands = generated.get(def.id) ?? generateStrands(def);
    generated.set(def.id, strands);
    return strands;
  };

  for (const [g, group] of file.polylist.entries()) {
    const tiles: MeasuredTile[] = [];
    for (const [t, placed] of group.tiles.entries()) {
      // Version 0.2 let people delete a definition that was still in use, but placed tiles have their own copy.
      if (!defs.has(placed.polygonID) && isFullTile(placed) && !addDef(placed)) {
        return err({ kind: 'malformed', path: `polylist.${g}.tiles.${t}.patterns` });
      }
      const def = defs.get(placed.polygonID);
      if (!def) return err({ kind: 'missingTileDef' });
      const ownStrands = importOwnStrands(placed, def, defined(stored.get(def.id), 'stored strands'));
      if (ownStrands === 'malformed')
        return err({ kind: 'malformed', path: `polylist.${g}.tiles.${t}.patterns` });
      const tile: MeasuredTile = {
        id: tileId(newId()),
        def: def.id,
        toGroup: affine(placed.transform),
        ...(ownStrands ? { ownStrands } : {}),
      };
      tiles.push(tile);
      let map: readonly (StrandIndex | null)[] | undefined;
      renumbered.set(`${g}/${t}`, {
        tile: tile.id,
        strand: (old) => {
          if (ownStrands) return old < ownStrands.length ? strandIndex(old) : null;
          const before = placed.patterns ? importStrands(placed.patterns, def.shape) : stored.get(def.id);
          map ??= matchStrands(before ?? [], generatedFor(def));
          return map[old] ?? null;
        },
      });
    }
    if (tiles.length === 0) continue;
    const joins = importJoins(group.joinedEdges ?? [], tiles, defs, affine(group.transform));
    if (!joins) return err({ kind: 'malformed', path: `polylist.${g}.joinedEdges` });
    groups.push({
      kind: 'measured',
      id: groupId(newId()),
      toCanvas: affine(group.transform),
      tiles,
      ...joins,
    });
  }

  const byId = new Map([...defs.values()].map((def) => [def.id, def]));
  const design: Design = {
    palette,
    groups,
    crop: {
      enabled: file.cropData?.cropMode ?? true,
      points: importCropPoints(file.cropData?.vertices ?? [], groups, byId),
    },
    colors: importColors(file, renumbered, newId),
    settings: importSettings(file.stripViewParams ?? {}),
    view: affine(file.canvasTransform),
  };
  return ok({ storedStrands: stored, design: { ...design, colors: colorsWithParts(design) } });
}

/** Only a crop line can put pieces of one strand into different strips. */
function colorsWithParts(design: Design): readonly ColorGroup[] {
  if (design.colors.length === 0 || !cropRegion(indexDesign(design))) return design.colors;
  const strands = new Map(design.palette.map((def) => [def.id, generateStrands(def)]));
  const traced = design.groups.map(({ id }) => traceGroup(design, id, strands));
  return findPaintedPieces(design.colors, traced);
}

const affine = <A extends Space, B extends Space>([x, y]: LegacyMatrix): Affine<A, B> => ({
  a: x[0],
  b: y[0],
  c: x[1],
  d: y[1],
  e: x[2],
  f: y[2],
});

/** Tiles in the palette are turned about their centre, and nothing else. */
function turnOf({ transform }: LegacyTile): number {
  if (!transform) return 0;
  const { a, b } = affine<'tile', 'group'>(transform);
  return Math.atan2(b, a);
}

const isFullTile = (placed: LegacyPlacement): placed is LegacyPlacement & LegacyTile =>
  placed.vertices !== undefined && placed.patterns !== undefined;

const edgesExist = (tile: Pick<LegacyTile, 'patterns' | 'vertices'>): boolean =>
  tile.patterns.every((p) =>
    [p.start.edge, p.end.edge].every((edge) => edge >= 0 && edge < tile.vertices.length),
  );

const importStrands = (strands: readonly LegacyStrand[], shape: TileShape): readonly Strand[] => {
  const place = (end: LegacyStrand['start']) => ({
    line: end.edge,
    proportion: end.proportion,
    point: { x: end.coords[0], y: end.coords[1] },
  });
  return finishStrands(
    strands.map((strand, i) => ({
      start: place(strand.start),
      end: place(strand.end),
      corners: strand.internalVertices.map(([x, y]) => ({ x, y })),
      source: strandIndex(i),
      ...(strand.customIndex === undefined ? {} : { template: strand.customIndex }),
    })),
    shapeEdges(shape),
  );
};

/** Only version 0.2 files store strands per placed tile. They matter when they differ from the definition's. */
function importOwnStrands(
  placed: LegacyPlacement,
  def: TileDef,
  defStrands: readonly Strand[],
): readonly StrandSpec[] | null | 'malformed' {
  if (!isFullTile(placed)) return null;
  if (!edgesExist({ patterns: placed.patterns, vertices: placed.vertices })) return 'malformed';
  if (placed.vertices.length !== shapeVertices(def.shape).length) return 'malformed';
  const own = importStrands(placed.patterns, def.shape);
  const same =
    own.length === defStrands.length && matchStrands(own, defStrands).every((match) => match !== null);
  const fromMotif = def.motif.kind !== 'none' && def.motif.kind !== 'infer';
  if (own.length === 0 || (same && fromMotif)) return null;
  const sides = placed.vertices.length;
  return placed.patterns.map((strand) => ({
    start: { edge: edgeIndex(strand.start.edge, sides), proportion: strand.start.proportion },
    end: { edge: edgeIndex(strand.end.edge, sides), proportion: strand.end.proportion },
    path: { kind: 'absolute', points: strand.internalVertices.map(([x, y]) => ({ x, y })) },
    ...(strand.customIndex === undefined ? {} : { template: strand.customIndex }),
  }));
}

function importMotif(tile: LegacyTile, shape: TileShape): Motif {
  if (tile.infer) return { kind: 'infer' };
  const params = tile.patternParams;
  if (!params) return { kind: 'none' };
  const angle = degrees(params.param1);
  switch (params.index) {
    case 0:
      return { kind: 'star', angle, depth: params.param2 };
    case 1:
      return { kind: 'rosette', angle, depth: params.param2 };
    case 2:
      return { kind: 'extendedRosette', angle, depth: params.param2 };
    case 3:
      return { kind: 'hankin', angle, offset: params.param2 };
    case 4:
      return { kind: 'infer' };
    default:
      return { kind: 'custom', templates: (tile.customTemplate ?? []).map((t) => importTemplate(t, shape)) };
  }
}

/** A template that was added and not changed since says mirrorNoCrop, but is drawn like mirrorCrop. */
function symmetryOf({
  symmetrySpec,
  isSymmetric = symmetrySpec !== 'noMirror',
  isCropped = symmetrySpec === 'mirrorCrop',
}: LegacyTemplate): TemplateSymmetry {
  if (!isSymmetric) return 'none';
  return isCropped ? 'mirrorExtend' : 'mirrorTruncate';
}

function importTemplate(template: LegacyTemplate, shape: TileShape): CustomTemplate {
  const edges = shapeEdges(shape);
  const sides = edges.length;
  const pairs = template.applicableEdges.map(
    ([start, end, flipped]): EdgePair => ({
      start: edgeIndex(start, sides),
      end: edgeIndex(end, sides),
      flipped: Boolean(flipped),
    }),
  );
  const rule = {
    kind: 'every',
    interval: template.patternInterval,
    start: template.startEdge,
    span: template.patternDepth,
  } as const;
  // Strata has a template marked as following the rule whose edges don't.
  const followsRule = template.edgesSpec === 'auto' && samePairs(pairs, edgePairs(rule, sides));

  // Legacy control points are in the tile frame, dragged on the template's first edge.
  const edge = defined(edges[edgeIndex(template.startEdge, sides)], 'start edge');
  const origin = alongEdge(edge, template.startProportion);
  const along = direction(edge);
  const turn = rotation<'tile', 'edge'>(-Math.atan2(along.y, along.x));
  const length = edgeLengthOf(edge);
  return {
    edges: followsRule ? rule : { kind: 'manual', pairs },
    startOffset: template.startProportion - 0.5,
    endOffset: template.endProportion - 0.5,
    symmetry: symmetryOf(template),
    controlPoints: template.points.map(({ transform: [x, y] }) =>
      scale(apply(turn, subtract({ x: x[2], y: y[2] }, origin)), 1 / length),
    ),
  };
}

const samePairs = (a: readonly EdgePair[], b: readonly EdgePair[]): boolean =>
  a.length === b.length &&
  a.every(
    (pair, i) => pair.start === b[i]?.start && pair.end === b[i]?.end && pair.flipped === b[i]?.flipped,
  );

/** Files list each join from both sides and don't say whether it is planar. null when an edge doesn't exist. */
function importJoins(
  listed: readonly (readonly [readonly [number, number], readonly [number, number]])[],
  tiles: readonly MeasuredTile[],
  defs: ReadonlyMap<LegacyTileId, TileDef>,
  toCanvas: Affine<'group', 'canvas'>,
): { readonly planarJoins: readonly Join[]; readonly nonPlanarJoins: readonly Join[] } | null {
  const shapes = new Map([...defs.values()].map((def) => [def.id, def.shape]));
  const resolve = ([t, e]: readonly [number, number]) => {
    const tile = tiles[t];
    if (!tile) return null;
    const lines = shapeEdges(defined(shapes.get(tile.def), 'shape'));
    const line = lines[e];
    if (!line) return null;
    const place = compose(toCanvas, tile.toGroup);
    return {
      ref: { tile: tile.id, edge: edgeIndex(e, lines.length) },
      from: apply(place, line[0]),
      to: apply(place, line[1]),
    };
  };
  const partner = new Map<string, readonly [number, number]>();
  for (const [a, b] of listed) {
    partner.set(a.join(), b);
    partner.set(b.join(), a);
  }
  const planarJoins: Join[] = [];
  const nonPlanarJoins: Join[] = [];
  const done = new Set<string>();
  for (const [a, b] of listed) {
    if (done.has(a.join()) || done.has(b.join())) continue;
    if (partner.get(a.join())?.join() !== b.join() || partner.get(b.join())?.join() !== a.join()) continue;
    done.add(a.join()).add(b.join());
    const one = resolve(a);
    const other = resolve(b);
    if (!one || !other) return null;
    const planar = samePlace(one.from, other.to) && samePlace(one.to, other.from);
    (planar ? planarJoins : nonPlanarJoins).push({ a: one.ref, b: other.ref });
  }
  return { planarJoins, nonPlanarJoins };
}

/** Files store crop points as canvas coordinates, so find the tile feature that is there. */
function importCropPoints(
  saved: readonly { readonly x: number; readonly y: number }[],
  groups: readonly MeasuredGroup[],
  defs: ReadonlyMap<TileDefId, TileDef>,
): readonly CropPoint[] {
  if (saved.length === 0) return [];
  const candidates: { readonly point: CropPoint; readonly at: Point<'canvas'> }[] = [];
  for (const kind of ['vertex', 'edgeMidpoint', 'center'] as const) {
    for (const group of groups) {
      for (const { id: tile, def, toGroup } of group.tiles) {
        const place = compose(group.toCanvas, toGroup);
        const { shape } = defined(defs.get(def), 'tile definition');
        if (kind === 'vertex') {
          shapeVertices(shape).forEach((at, vertex) => {
            candidates.push({ point: { kind, tile, vertex }, at: apply(place, at) });
          });
        } else if (kind === 'edgeMidpoint') {
          const lines = shapeEdges(shape);
          lines.forEach((line, i) => {
            const edge = { tile, edge: edgeIndex(i, lines.length) };
            candidates.push({ point: { kind, edge }, at: apply(place, midpoint(line)) });
          });
        } else {
          candidates.push({ point: { kind, tile }, at: apply(place, { x: 0, y: 0 }) });
        }
      }
    }
  }
  const chosen = new Set<CropPoint>();
  for (const target of saved) {
    let best: CropPoint | null = null;
    let bestDistance: number = TOLERANCE.position;
    for (const { point, at } of candidates) {
      // Neighbouring tiles have a corner in the same place only up to a few 1e-4 px, and cut strands have to
      // be more exact than that. So take the nearest one, and the first if several are equally near.
      const away = distance(at, target);
      if (away < bestDistance) {
        best = point;
        bestDistance = away;
      }
    }
    if (best) chosen.add(best);
  }
  return [...chosen];
}

function importColors(
  file: LegacyDocument,
  renumbered: ReadonlyMap<
    string,
    { readonly tile: TileId; readonly strand: (old: number) => StrandIndex | null }
  >,
  newId: () => string,
): readonly ColorGroup[] {
  const colors = (file.colorMap ?? []).flatMap(({ color, strips }): readonly ColorGroup[] => {
    const hex = hexColor(color.hex);
    const kept = strips
      .map(({ patternList }) =>
        patternList.flatMap((ref): readonly StrandRef[] => {
          const placed = ref && renumbered.get(`${ref[0]}/${ref[1]}`);
          const strand = placed ? placed.strand(ref[2]) : null;
          return placed && strand !== null ? [{ tile: placed.tile, strand }] : [];
        }),
      )
      .filter((refs) => refs.length > 0);
    // Old files list every swatch, most of them without strips.
    if (!hex || kept.length === 0) return [];
    return [{ id: colorGroupId(newId()), color: hex, name: color.name ?? hex, strips: kept }];
  });
  return mergeSameColors(colors);
}

function importSettings(saved: NonNullable<LegacyDocument['stripViewParams']>): StripSettings {
  // The legacy app skips a saved 0 and keeps whatever was on the slider. Here 0 means 0.
  return snapSettings({
    thickness: saved.thickness ?? DEFAULT_SETTINGS.thickness,
    extension: saved.extension ?? DEFAULT_SETTINGS.extension,
    outline: saved.outline ?? DEFAULT_SETTINGS.outline,
    stripHeight: saved.stripHeight ?? DEFAULT_SETTINGS.stripHeight,
    widthFactor: saved.widthFactor ?? DEFAULT_SETTINGS.widthFactor,
    interSpacing: saved.interSpacing ?? DEFAULT_SETTINGS.interSpacing,
    printWidth: saved.printWidth ?? DEFAULT_SETTINGS.printWidth,
    printHeight: saved.printHeight ?? DEFAULT_SETTINGS.printHeight,
  });
}
