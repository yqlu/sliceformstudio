import { edgeIndex } from '../../core/brand.ts';
import type { Design } from '../../core/model/design.ts';
import { allTiles, indexDesign } from '../../core/model/designIndex.ts';
import { sameData } from '../../core/model/sameData.ts';
import { shapeEdges } from '../../core/model/shape.ts';
import { strandsIn } from '../../core/pattern/strandsIn.ts';
import { sameTiles } from './editorState.ts';

/** Whether strips look the same in two states of a design. Tiles without strands can't be seen there. */
export const sameStrips = (a: Design, b: Design): boolean =>
  a.settings === b.settings &&
  sameData(a.colors, b.colors) &&
  (sameTiles(a, b) || sameData(stripsOf(a), stripsOf(b)));

/** What strips are made of: the strands of each tile that has any, where it is, what it is joined to, and the crop. */
function stripsOf(design: Design): unknown {
  const index = indexDesign(design);
  const all = strandsIn(index);
  return Object.fromEntries(
    allTiles(index).flatMap((placed) => {
      const { id, def } = placed;
      const { strands } = all.of(id);
      if (strands.length === 0) return [];
      // Strands turn back at a tile without any, but not at a free edge.
      const joins = shapeEdges(def.shape).map(
        (_, i, { length }) => index.partner({ tile: id, edge: edgeIndex(i, length) })?.edge ?? null,
      );
      return [[id, { strands, at: index.toCanvas(placed), joins, crop: placed.group.crop }]];
    }),
  );
}
