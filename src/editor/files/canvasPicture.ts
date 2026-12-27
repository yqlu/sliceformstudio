import { freeEdges } from '../../core/commands/edges.ts';
import { cropOf } from '../../core/crop/crop.ts';
import { roundTo } from '../../core/geometry/numeric.ts';
import { apply } from '../../core/geometry/space.ts';
import type { Group } from '../../core/model/design.ts';
import { allTiles, type DesignIndex } from '../../core/model/designIndex.ts';
import { shapeVertices } from '../../core/model/shape.ts';
import { isDrawn } from '../../core/model/tile.ts';
import { strandsIn } from '../../core/pattern/strandsIn.ts';
import { endsOf, groupLayers, type Layer, outlineInGroup } from '../canvas/groupLayers.ts';
import { lineWidths } from '../canvas/lineWidths.ts';
import { type Box, boxAround } from '../drawing/box.ts';
import type { Mode } from '../drawing/colorModes.ts';
import { colorStyle } from '../drawing/fileColors.ts';
import { dotsPath, matrix, polygonPath, segmentsPath, strandsPath } from '../drawing/paths.ts';

/** About how large a picture is shown, in px. Its lines are as wide as those of a design that is so large on the canvas. */
const SHOWN_SIZE = 300;

/** null if there is nothing on the canvas. */
export const boxOfTiles = (index: DesignIndex): Box | null =>
  boxAround(
    allTiles(index).flatMap((tile) =>
      shapeVertices(tile.def.shape).map((corner) => apply(index.toCanvas(tile), corner)),
    ),
  );

/**
 * Tiles as an SVG file, with everything that GroupDrawing draws of them: joined edges in their color, dots at free corners, and
 * the line around a crop, with nothing left outside it but edges.
 */
export function canvasPicture(index: DesignIndex, part: Box, mode: Mode): string {
  const [width, height] = [part.right - part.left, part.bottom - part.top];
  const px = lineWidths(SHOWN_SIZE / Math.max(width, height));
  const wide = (line: number): string => `stroke-width="${roundTo(line, 2)}"`;
  const strands = strandsIn(index);
  const ids = new Map(strands.all.map((shared, i) => [shared, `s${i}`]));
  const definitions = [...ids].map(([shared, id]) => `<path id="${id}" d="${strandsPath(shared.strands)}"/>`);

  const layerPicture = ({ tiles, joins, linked }: Layer, clip: string): string => {
    const edges = freeEdges(index, tiles).map(({ line }) => line);
    const motifs = tiles.map(
      ({ id, toGroup }) => `<use href="#${ids.get(strands.of(id))}" transform="${matrix(toGroup)}"/>`,
    );
    const inferred = tiles.filter(({ def }) => !isDrawn(def));
    const yellow =
      inferred.length > 0
        ? `\n<path fill="var(--tile-inferred)"${clip} d="${inferred.map(outlineInGroup).join('')}"/>`
        : '';
    return `<path fill="var(--tile)"${clip} d="${tiles.map(outlineInGroup).join('')}"/>${yellow}
<g stroke="var(--strand)" ${wide(px.strand)}${clip}>${motifs.join('')}</g>
<path stroke="var(--edge-free)" ${wide(px.edge)} d="${segmentsPath(edges)}"/>
<path stroke="var(--edge-joined)" ${wide(px.edge)} d="${segmentsPath([...joins, ...linked])}"/>
<path stroke="var(--edge-free)" ${wide(px.handle)} stroke-linecap="round" d="${dotsPath(endsOf(edges))}"/>`;
  };
  const groupPicture = (group: Group, i: number): string => {
    const crop = cropOf(group);
    const line = crop && polygonPath(crop);
    const layers = groupLayers(index, group).map((layer) =>
      layerPicture(layer, line ? ` clip-path="url(#c${i})"` : ''),
    );
    const cut = `<clipPath id="c${i}"><path d="${line}"/></clipPath>
<path stroke="var(--ink)" ${wide(px.edge)} stroke-dasharray="${roundTo(4 * px.edge, 2)}" d="${line}"/>`;
    return `<g transform="${matrix(group.toCanvas)}">\n${[...layers, line ? cut : ''].join('\n')}\n</g>`;
  };
  const viewBox = [part.left, part.top, width, height].map((side) => roundTo(side, 1));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox.join(' ')}" fill="none" stroke-linejoin="round">
${colorStyle(['tile', 'tile-inferred', 'strand', 'edge-free', 'edge-joined', 'ink'], mode)}
<defs>${definitions.join('')}</defs>
${index.design.groups.map(groupPicture).join('\n')}
</svg>`;
}
