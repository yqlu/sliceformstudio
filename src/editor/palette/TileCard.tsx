import { Pencil } from 'lucide-react';
import { memo } from 'react';
import type { TileDef } from '../../core/model/tile.ts';
import { TileDrawing } from '../drawing/TileDrawing.tsx';
import { selectionOf } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { MOTIF_NAMES, tileName } from '../text/names.ts';
import { IconButton } from '../ui/icon-button.tsx';

/** px */
const DRAWING_SIZE = 104;

/** A tile definition in the palette. */
export const TileCard = memo(function TileCard({ def }: { readonly def: TileDef }) {
  const isSelected = useEditor((state) => {
    const selection = selectionOf(state);
    return selection.kind === 'tileDef' && selection.def === def.id;
  });
  const isEdited = useEditor(({ panel }) => panel?.kind === 'motif' && panel.def === def.id);
  const name = tileName(def.shape);
  const { select, showPanel } = editorStore.getState();
  return (
    <li className="relative shrink-0 border-line border-r column:border-r-0 column:border-b">
      <button
        type="button"
        aria-pressed={isSelected}
        aria-label={`${name}, ${MOTIF_NAMES[def.motif.kind]}`}
        onClick={() => select({ kind: 'tileDef', def: def.id })}
        className="flex h-full w-full flex-col items-center gap-2 p-3 -outline-offset-2 transition-colors hover:bg-hover aria-pressed:bg-accent-soft"
      >
        <span className="flex size-tile-drawing items-center justify-center column:h-auto column:min-h-14">
          <TileDrawing def={def} size={DRAWING_SIZE} />
        </span>
        <span className="w-full text-left leading-tight">
          <span className="block font-medium">{name}</span>
          <span className="block text-ink-muted text-small">{MOTIF_NAMES[def.motif.kind]}</span>
        </span>
      </button>
      <div className="absolute right-1.5 bottom-1.5">
        <IconButton
          icon={Pencil}
          label="Edit motif"
          side="right"
          aria-expanded={isEdited}
          onClick={() => showPanel({ kind: 'motif', def: def.id })}
        />
      </div>
    </li>
  );
});
