import { z } from 'zod';

// The parts of a legacy save file that are not derived from other parts. Everything else is ignored.

const goodMatrix = z.tuple([
  z.tuple([z.number(), z.number(), z.number()]),
  z.tuple([z.number(), z.number(), z.number()]),
  z.unknown(),
]);
// A bug in an early version saved NaN, which JSON turns into null. Put such a tile at the origin.
const nullRow = z.tuple([z.null(), z.null(), z.null()]);
const lostMatrix = z.tuple([nullRow, nullRow, z.unknown()]).transform(
  (): z.infer<typeof goodMatrix> => [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
);
const matrix = z.union([goodMatrix, lostMatrix]);
export type LegacyMatrix = z.infer<typeof matrix>;

const coords = z.tuple([z.number(), z.number()]);

const strandEnd = z.object({ edge: z.number().int(), proportion: z.number(), coords });
const strand = z.object({
  start: strandEnd,
  end: strandEnd,
  internalVertices: z.array(coords),
  customIndex: z.number().int().optional(),
});
export type LegacyStrand = z.infer<typeof strand>;

const customTemplate = z.object({
  startEdge: z.coerce.number().int().catch(0),
  patternDepth: z.coerce.number().int().catch(1),
  patternInterval: z.coerce.number().int().catch(1),
  startProportion: z.number(),
  endProportion: z.number(),
  /** Only the choice shown in the form. The two after it decide how the strands are drawn. */
  symmetrySpec: z.enum(['mirrorCrop', 'mirrorNoCrop', 'noMirror']),
  isSymmetric: z.boolean().optional(),
  isCropped: z.boolean().optional(),
  edgesSpec: z.enum(['auto', 'manual']),
  applicableEdges: z.array(z.tuple([z.number().int(), z.number().int()], z.unknown())),
  points: z.array(z.object({ transform: matrix })),
});
export type LegacyTemplate = z.infer<typeof customTemplate>;

/**
 * Normally a whole number. Opening a file with an empty palette makes the legacy app number new definitions
 * with -Infinity, which JSON turns into null.
 */
const polygonID = z.number().nullable();
export type LegacyTileId = z.infer<typeof polygonID>;

const tile = z.object({
  polygonID,
  infer: z.boolean().default(false),
  vertices: z.array(z.object({ x: z.number(), y: z.number() })).min(3),
  patterns: z.array(strand),
  transform: matrix.optional().catch(undefined),
  patternParams: z
    .object({
      index: z.coerce.number().int().min(0).max(5),
      param1: z.coerce.number(),
      param2: z.coerce.number(),
    })
    .nullish(),
  customTemplate: z.array(customTemplate).nullish(),
});
export type LegacyTile = z.infer<typeof tile>;

const edgeRef = z.tuple([z.number().int(), z.number().int()]);

const group = <T extends z.ZodType>(placedTile: T) =>
  z.object({
    transform: matrix,
    tiles: z.array(placedTile),
    joinedEdges: z.array(z.tuple([edgeRef, edgeRef])).nullish(),
  });

const placement = z.object({ polygonID, transform: matrix });

const setting = z.number().nullish();

const document = <T extends z.ZodType>(placedTile: T) =>
  z.object({
    palette: z.array(tile),
    polylist: z.array(group(placedTile)),
    canvasTransform: matrix,
    cropData: z
      .object({
        vertices: z.array(z.object({ x: z.number(), y: z.number() })),
        cropMode: z.boolean().default(true),
      })
      .nullish(),
    colorMap: z
      .array(
        z.object({
          color: z.object({ hex: z.string(), name: z.string().optional() }),
          strips: z.array(
            z.object({ patternList: z.array(z.tuple([z.number(), z.number(), z.number()]).nullable()) }),
          ),
        }),
      )
      .nullish(),
    stripViewParams: z
      .object({
        thickness: setting,
        extension: setting,
        outline: z.boolean().nullish(),
        stripHeight: setting,
        widthFactor: setting,
        interSpacing: setting,
        printHeight: setting,
        printWidth: setting,
      })
      .nullish(),
  });

/** Version 0.3 stores placed tiles as a definition and a position. */
export const documentV03 = document(placement);
/** Version 0.2 stores every placed tile in full, with its own strands. */
export const documentV02 = document(tile.extend({ transform: matrix }));

export type LegacyPlacement = z.infer<typeof placement> & Partial<LegacyTile>;
export interface LegacyDocument extends Omit<z.infer<typeof documentV03>, 'polylist'> {
  readonly polylist: readonly {
    readonly transform: LegacyMatrix;
    readonly tiles: readonly LegacyPlacement[];
    readonly joinedEdges?:
      | readonly (readonly [readonly [number, number], readonly [number, number]])[]
      | null
      | undefined;
  }[];
}
