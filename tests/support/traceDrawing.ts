import { defined, edgeIndex, groupId, strandIndex, tileDefId, tileId } from '../../src/core/brand.ts';
import { polygonEdges, vertexMean } from '../../src/core/geometry/polygon.ts';
import { type Point, translation } from '../../src/core/geometry/space.ts';
import { cross, dot, samePlace, subtract } from '../../src/core/geometry/vector.ts';
import {
  DEFAULT_SETTINGS,
  type Design,
  type EdgeRef,
  EMPTY_DESIGN,
  type Join,
  type MeasuredTile,
} from '../../src/core/model/design.ts';
import type { TileDef } from '../../src/core/model/tile.ts';
import { finishStrands, type PathEnd, type Strand } from '../../src/core/pattern/strand.ts';
import { APART } from '../../src/core/tolerances.ts';
import type { StrandTable } from '../../src/core/trace/traceGroup.ts';
import type { XY } from './recordings.ts';

/** A tile and its strands, all as points of the group. Strands start and end on edges of the tile. */
export interface DrawnTile {
  readonly corners: readonly XY[];
  readonly strands: readonly (readonly XY[])[];
}

/**
 * Makes a design with one group out of a drawing. Edges that lie on each other are joined, unless `joined`
 * says otherwise. Each tile gets a definition of its own.
 */
export function drawDesign(
  tiles: readonly DrawnTile[],
  joined: (a: EdgeRef, b: EdgeRef) => boolean = () => true,
): { readonly design: Design; readonly strands: StrandTable } {
  const palette: TileDef[] = [];
  const placed: MeasuredTile[] = [];
  const strands = new Map<TileDef['id'], readonly Strand[]>();
  const edges: { readonly ref: EdgeRef; readonly from: Point<'group'>; readonly to: Point<'group'> }[] = [];

  tiles.forEach((tile, t) => {
    const corners = tile.corners.map(([x, y]): Point<'group'> => ({ x, y }));
    const middle = vertexMean(corners);
    const local = ([x, y]: XY): Point<'tile'> => ({ x: x - middle.x, y: y - middle.y });
    const def: TileDef = {
      id: tileDefId(`definition ${t}`),
      shape: { kind: 'measured', vertices: tile.corners.map(local) },
      motif: { kind: 'none' },
    };
    const lines = polygonEdges(tile.corners.map(local));
    const endAt = (point: Point<'tile'>): PathEnd => {
      const line = lines.findIndex(([from, to]) => {
        const along = subtract(to, from);
        const reach = dot(subtract(point, from), along) / dot(along, along);
        return Math.abs(cross(subtract(point, from), along)) < 1e-6 && reach >= 0 && reach <= 1;
      });
      const [from, to] = defined(lines[line], `edge at ${point.x}, ${point.y}`);
      const along = subtract(to, from);
      return { line, proportion: 1 - dot(subtract(point, from), along) / dot(along, along), point };
    };
    palette.push(def);
    strands.set(
      def.id,
      finishStrands(
        tile.strands.map((drawn, i) => {
          const points = drawn.map(local);
          return {
            start: endAt(defined(points[0], 'start')),
            end: endAt(defined(points.at(-1), 'end')),
            corners: points.slice(1, -1),
            source: strandIndex(i),
          };
        }),
        lines,
      ),
    );
    placed.push({
      id: tileId(`tile ${t}`),
      def: def.id,
      toGroup: translation<'tile', 'group'>(middle.x, middle.y),
    });
    polygonEdges(corners).forEach(([from, to], e) => {
      edges.push({ ref: { tile: tileId(`tile ${t}`), edge: edgeIndex(e, corners.length) }, from, to });
    });
  });

  const planarJoins = edges.flatMap((one, i): readonly Join[] => {
    const other = edges
      .slice(i + 1)
      .find(({ from, to }) => samePlace(from, one.to, APART) && samePlace(to, one.from, APART));
    return other && joined(one.ref, other.ref) ? [{ a: one.ref, b: other.ref }] : [];
  });
  return {
    strands,
    design: {
      ...EMPTY_DESIGN,
      palette,
      groups: [
        {
          kind: 'measured',
          id: groupId('group'),
          toCanvas: translation<'group', 'canvas'>(0, 0),
          tiles: placed,
          planarJoins,
          nonPlanarJoins: [],
        },
      ],
      settings: DEFAULT_SETTINGS,
    },
  };
}
