import { Plus } from 'lucide-react';
import { shownDesign } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { Button } from '../ui/button.tsx';
import { TileCard } from './TileCard.tsx';

/** The tile definitions of the design: a column on the left, or a strip at the bottom of a small screen. */
export function Palette() {
  const palette = useEditor((state) => shownDesign(state).palette);
  const isEmpty = useEditor((state) => state.opening === null) && palette.length === 0;
  return (
    <section
      aria-label="Tiles"
      className="flex h-palette-strip shrink-0 border-line border-t bg-table column:h-auto column:w-palette column:flex-col column:border-t-0 column:border-r"
    >
      <header className="flex items-center justify-between border-line p-2 column:border-b column:pl-3">
        <h2 className="hidden font-semibold column:block">Tiles</h2>
        <Button look="quiet" onClick={() => editorStore.getState().showDialog({ kind: 'newTile' })}>
          <Plus className="size-icon" aria-hidden />
          Add tile
        </Button>
      </header>
      {isEmpty ? (
        <p className="self-center p-3 text-ink-muted column:self-start">No tiles yet.</p>
      ) : (
        <ul className="flex min-h-0 flex-1 overflow-auto column:flex-col">
          {palette.map((def) => (
            <TileCard key={def.id} def={def} />
          ))}
        </ul>
      )}
    </section>
  );
}
