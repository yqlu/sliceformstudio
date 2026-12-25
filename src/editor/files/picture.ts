import { EDGE_UNIT, roundTo } from '../../core/geometry/numeric.ts';
import { apply } from '../../core/geometry/space.ts';
import type { Design } from '../../core/model/design.ts';
import { allTiles, DesignIndex, type PlacedTile } from '../../core/model/designIndex.ts';
import { shapeVertices } from '../../core/model/shape.ts';
import type { TileDef } from '../../core/model/tile.ts';
import { placeStrands } from '../../core/pattern/place.ts';
import { boxAround } from '../drawing/box.ts';
import { layersOf } from '../drawing/layers.ts';
import { matrix, motifPath, polygonPath, strandsPath } from '../drawing/paths.ts';

/** The same as in theme.css. A picture is a document of its own, which can't use the colors of the page. */
export const PICTURE_COLORS = { tile: '#f8fafc', strand: '#a3afc0', 'edge-free': '#465369' } as const;

/** About how large pictures are shown, in px. */
const SHOWN_SIZE = 140;

/** Lines are as wide on the screen as they say, however large the picture is shown. */
const LINE = 'vector-effect="non-scaling-stroke"';

/**
 * A design as an SVG file: outlines and strands as on the canvas, but no marks for joined edges. null if there is nothing
 * on the canvas.
 */
export function pictureOf(design: Design): string | null {
  // indexDesign keeps the last few for the design at hand and its previews.
  const index = new DesignIndex(design);
  const tiles = allTiles(index);
  const outlines = tiles.map((tile) =>
    shapeVertices(tile.def.shape).map((corner) => apply(index.toCanvas(tile), corner)),
  );
  const box = boxAround(outlines.flat());
  if (!box) return null;
  const [width, height] = [box.right - box.left, box.bottom - box.top];
  const size = Math.max(width, height);
  const margin = (2 * size) / SHOWN_SIZE;
  const viewBox = [box.left - margin, box.top - margin, width + 2 * margin, height + 2 * margin].map(
    Math.round,
  );
  // Where tiles are tiny, normal lines would run into each other.
  const tileEdge = (EDGE_UNIT * SHOWN_SIZE) / size;
  const edgeWidth = roundTo(Math.min(1, Math.max(0.35, tileEdge / 10)), 2);
  const strandWidth = roundTo(edgeWidth * 0.6, 2);

  const idOf = (def: TileDef): string => `s${design.palette.indexOf(def)}`;
  const strandsOf = (placed: PlacedTile): string => {
    const { tile, def } = placed;
    // Four decimals are enough for a picture.
    const transform = matrix(index.toCanvas(placed)).replace(/(\.\d{4})\d+/g, '$1');
    if (!tile.ownStrands) return `<use href="#${idOf(def)}" transform="${transform}"/>`;
    const path = strandsPath(placeStrands(def.shape, tile.ownStrands));
    return `<path d="${path}" transform="${transform}" ${LINE}/>`;
  };
  const definitions = design.palette.map((def) => `<path id="${idOf(def)}" d="${motifPath(def)}" ${LINE}/>`);
  const { tile, strand, 'edge-free': edge } = PICTURE_COLORS;
  const layers = layersOf(outlines);
  const numbers = Array.from({ length: Math.max(...layers) + 1 }, (_, number) => number);
  const isIn = (number: number) => (_: unknown, i: number) => layers[i] === number;
  // Drawn twice: strands lie on the tiles, but behind their edges.
  const outlineOf = (number: number): string =>
    `<path id="t${number}" d="${outlines.filter(isIn(number)).map(polygonPath).join('')}" ${LINE}/>`;
  const layer = (number: number): string => {
    return `<use href="#t${number}" fill="${tile}"/>
<g stroke="${strand}" stroke-width="${strandWidth}">${tiles.filter(isIn(number)).map(strandsOf).join('')}</g>
<use href="#t${number}" stroke="${edge}" stroke-width="${edgeWidth}"/>`;
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox.join(' ')}" fill="none" stroke-linejoin="round">
<defs>${[...definitions, ...numbers.map(outlineOf)].join('')}</defs>
${numbers.map(layer).join('\n')}
</svg>`;
}
