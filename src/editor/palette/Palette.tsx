import { Plus } from 'lucide-react';
import { useMemo } from 'react';
import { defined, type EdgeIndex, edgeIndex, type TileDefId, type TileId } from '../../core/brand.ts';
import type { EdgeRef } from '../../core/model/design.ts';
import type { DesignIndex } from '../../core/model/designIndex.ts';
import { shapeEdges } from '../../core/model/shape.ts';
import type { TileDef } from '../../core/model/tile.ts';
import { type Highlight, useHighlight } from '../canvas/highlights.ts';
import { joinCommand, problemWith } from '../canvas/joinable.ts';
import { sceneOf } from '../canvas/scene.ts';
import { selectedTiles, sharedDef } from '../canvas/selectedTiles.ts';
import { type Switches, selectionOf, shownDesign } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { tileNames } from '../text/names.ts';
import { Button } from '../ui/button.tsx';
import { DraggedTile } from './DraggedTile.tsx';
import { CARD_HELP, TileCard } from './TileCard.tsx';
import { ToolButtons } from './ToolButtons.tsx';

/** The tile definitions of the design: a column on the left, or a strip at the bottom of a small screen. */
export function Palette() {
  const { index } = useEditor((state) => sceneOf(shownDesign(state)));
  const { palette } = index.design;
  const names = useMemo(() => tileNames({ palette }), [palette]);
  const isEmpty = useEditor((state) => state.opening === null) && palette.length === 0;
  const selection = useEditor(selectionOf);
  const switches = useEditor((state) => state.switches);
  const clicked = selection.kind === 'group' ? sharedDef(selectedTiles(index, selection))?.id : undefined;
  const underPointer = defOf(useHighlight(tileUnderPointer), index);
  return (
    <section
      aria-label="Tiles"
      className="grid h-palette-strip shrink-0 grid-cols-[auto_1fr] grid-rows-[auto_1fr] border-line border-t bg-table column:flex column:h-auto column:w-palette column:flex-col column:border-t-0 column:border-r"
    >
      {/* This and the text below leave the same space for a scrollbar as the list, so that everything is in line. */}
      <header className="scrollbar-thin scrollbar-gutter-both flex shrink-0 items-center justify-between overflow-hidden border-line px-2 pt-2 column:border-b column:pb-2 column:pl-3">
        <h2 className="hidden font-semibold column:block">Tiles</h2>
        <Button look="quiet" onClick={() => editorStore.getState().showDialog({ kind: 'newTile' })}>
          <Plus className="size-icon" aria-hidden />
          Add tile
        </Button>
      </header>
      {isEmpty ? (
        // As high as the list, so that the tools below it stay where they are when the first tile comes.
        <p className="scrollbar-thin scrollbar-gutter-both row-span-2 self-center overflow-hidden p-3 text-ink-muted column:flex-1 column:self-start">
          No tiles yet.
        </p>
      ) : (
        <ul className="scrollbar-thin scrollbar-gutter-both row-span-2 flex min-h-0 flex-1 overflow-x-auto overflow-y-hidden column:flex-col column:overflow-y-auto column:overflow-x-hidden">
          {palette.map((def) => (
            <TileCard
              key={def.id}
              def={def}
              name={defined(names.get(def.id), 'name')}
              isCopyClicked={def.id === clicked}
              isCopyUnderPointer={def.id === underPointer}
              fitting={selection.kind === 'edge' ? edgesThatFit(selection.edge, def, index, switches) : NONE}
            />
          ))}
        </ul>
      )}
      <p id={CARD_HELP} hidden>
        Enter adds a copy to the canvas. The space bar selects the tile, to copy or delete it.
      </p>
      <ToolButtons />
      <DraggedTile />
    </section>
  );
}

/** Always the same list, so that no card is drawn again. */
const NONE: readonly EdgeIndex[] = [];

const edgesThatFit = (
  fixed: EdgeRef,
  { id, shape }: TileDef,
  index: DesignIndex,
  switches: Switches,
): readonly EdgeIndex[] =>
  shapeEdges(shape)
    .map((_, i, { length }) => edgeIndex(i, length))
    .filter((edge) => !problemWith(index, joinCommand(fixed, { def: id, edge }, switches)));

const defOf = (tile: TileId | undefined, index: DesignIndex): TileDefId | null =>
  tile && index.hasTile(tile) ? index.tile(tile).def.id : null;

function tileUnderPointer(highlight: Highlight | null): TileId | undefined {
  // While an edge is dragged, the tile that it belongs to is what matters.
  // A gap isn't about the tile whose edge it is named by.
  if (!highlight || highlight.kind === 'gap') return undefined;
  if ('edge' in highlight) return highlight.edge.tile;
  return 'tile' in highlight ? highlight.tile : undefined;
}
