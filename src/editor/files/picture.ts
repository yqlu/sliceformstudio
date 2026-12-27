import { EDGE_UNIT, roundTo } from '../../core/geometry/numeric.ts';
import { apply } from '../../core/geometry/space.ts';
import type { Design } from '../../core/model/design.ts';
import { allTiles, DesignIndex, type PlacedTile } from '../../core/model/designIndex.ts';
import { shapeVertices } from '../../core/model/shape.ts';
import { isDrawn } from '../../core/model/tile.ts';
import { strandsIn } from '../../core/pattern/strandsIn.ts';
import { boxAround } from '../drawing/box.ts';
import type { Mode } from '../drawing/colorModes.ts';
import { colorStyle } from '../drawing/fileColors.ts';
import { layersOf } from '../drawing/layers.ts';
import { matrix, polygonPath, strandsPath } from '../drawing/paths.ts';

/** About how large pictures are shown, in px. */
const SHOWN_SIZE = 140;

/** Lines are as wide on the screen as they say, however large the picture is shown. */
const LINE = 'vector-effect="non-scaling-stroke"';

/**
 * A design as an SVG file: outlines and strands as on the canvas, but no marks for joined edges. null if there is nothing
 * on the canvas.
 */
export function pictureOf(design: Design, mode: Mode): string | null {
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

  const strands = strandsIn(index);
  const ids = new Map(strands.all.map((shared, i) => [shared, `s${i}`]));
  const strandsOf = (placed: PlacedTile): string => {
    // Four decimals are enough for a picture.
    const transform = matrix(index.toCanvas(placed)).replace(/(\.\d{4})\d+/g, '$1');
    return `<use href="#${ids.get(strands.of(placed.id))}" transform="${transform}"/>`;
  };
  const definitions = [...ids].map(
    ([shared, id]) => `<path id="${id}" d="${strandsPath(shared.strands)}" ${LINE}/>`,
  );
  const layers = layersOf(outlines);
  const numbers = Array.from({ length: Math.max(...layers) + 1 }, (_, number) => number);
  const isIn = (number: number) => (_: unknown, i: number) => layers[i] === number;
  // Drawn twice: strands lie on the tiles, but behind their edges.
  const outlineOf = (number: number): string =>
    `<path id="t${number}" d="${outlines.filter(isIn(number)).map(polygonPath).join('')}" ${LINE}/>`;
  const inferredIn = (number: number): string => {
    const inferred = tiles.flatMap(({ def }, i) =>
      layers[i] === number && !isDrawn(def) ? [outlines[i] ?? []] : [],
    );
    return inferred.length > 0
      ? `\n<path fill="var(--tile-inferred)" d="${inferred.map(polygonPath).join('')}"/>`
      : '';
  };
  const layer = (number: number): string => {
    return `<use href="#t${number}" fill="var(--tile)"/>${inferredIn(number)}
<g stroke="var(--strand)" stroke-width="${strandWidth}">${tiles.filter(isIn(number)).map(strandsOf).join('')}</g>
<use href="#t${number}" stroke="var(--edge-free)" stroke-width="${edgeWidth}"/>`;
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox.join(' ')}" fill="none" stroke-linejoin="round">
${colorStyle(['tile', 'tile-inferred', 'strand', 'edge-free'], mode)}
<defs>${[...definitions, ...numbers.map(outlineOf)].join('')}</defs>
${numbers.map(layer).join('\n')}
</svg>`;
}
