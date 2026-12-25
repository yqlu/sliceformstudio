import { strandIndex } from '../brand.ts';
import { shapeEdges } from '../model/shape.ts';
import type { TileShape } from '../model/tile.ts';
import { finishStrands, type Strand } from '../pattern/strand.ts';
import type { LegacyPlacement, LegacyStrand, LegacyTile } from './schema.ts';

/** Version 0.2 stores placed tiles in full, version 0.3 only where they are. */
export const isFullTile = (placed: LegacyPlacement): placed is LegacyPlacement & LegacyTile =>
  placed.vertices !== undefined && placed.patterns !== undefined;

/** Whether all strands of a tile end on edges that it has. */
export const edgesExist = (tile: Pick<LegacyTile, 'patterns' | 'vertices'>): boolean =>
  tile.patterns.every((p) =>
    [p.start.edge, p.end.edge].every((edge) => edge >= 0 && edge < tile.vertices.length),
  );

export const importStrands = (strands: readonly LegacyStrand[], shape: TileShape): readonly Strand[] => {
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
