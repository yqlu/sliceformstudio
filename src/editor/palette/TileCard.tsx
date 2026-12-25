import { Pencil } from 'lucide-react';
import { type KeyboardEvent, memo, useEffect, useRef } from 'react';
import type { EdgeIndex } from '../../core/brand.ts';
import type { TileDef } from '../../core/model/tile.ts';
import { addToCanvas } from '../actions/tiles.ts';
import { type EdgeMark, TileDrawing } from '../drawing/TileDrawing.tsx';
import { selectionOf } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { editMotifLabel, MOTIF_NAMES } from '../text/names.ts';
import { IconButton } from '../ui/icon-button.tsx';
import { useCardPointer } from './useCardPointer.ts';

/** px */
const DRAWING_SIZE = 104;

/** The element that tells screen readers what can be done with a card. */
export const CARD_HELP = 'card-help';

interface TileCardProps {
  readonly def: TileDef;
  readonly name: string;
  /** One of its copies on the canvas was clicked. */
  readonly isCopyClicked: boolean;
  readonly isCopyUnderPointer: boolean;
  /** Its edges that the waiting edge on the canvas can be joined to. */
  readonly fitting: readonly EdgeIndex[];
}

/** A tile definition in the palette. */
export const TileCard = memo(function TileCard(props: TileCardProps) {
  const { def, name, isCopyClicked, isCopyUnderPointer, fitting } = props;
  const card = useRef<HTMLLIElement>(null);
  const { drawing, hovered, handlers } = useCardPointer(def);
  const isEdited = useEditor(({ panel }) => panel?.kind === 'motif' && panel.def === def.id);
  const selection = useEditor(selectionOf);
  const isSelected = selection.kind === 'tileDef' && selection.def === def.id;
  const picked = selection.kind === 'paletteEdge' && selection.def === def.id ? selection.edge : null;

  useEffect(() => {
    if (isSelected || isCopyClicked) card.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [isSelected, isCopyClicked]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (!event.repeat) addToCanvas(def.id);
  };
  return (
    <li ref={card} className="relative shrink-0 border-line border-r column:border-r-0 column:border-b">
      {(isCopyClicked || isCopyUnderPointer) && (
        <span className="absolute inset-x-0 top-0 h-1 bg-accent column:inset-y-0 column:right-auto column:h-auto column:w-1" />
      )}
      <button
        type="button"
        aria-pressed={isSelected}
        aria-label={`${name}, ${MOTIF_NAMES[def.motif.kind]}`}
        aria-describedby={CARD_HELP}
        data-on-edge={hovered !== null || undefined}
        {...handlers}
        onKeyDown={onKeyDown}
        className="flex h-full w-full cursor-grab touch-pan-x flex-col items-center gap-2 p-3 -outline-offset-2 transition-colors hover:bg-hover column:touch-pan-y aria-pressed:bg-accent-soft data-on-edge:cursor-pointer"
      >
        <span className="flex size-tile-drawing items-center justify-center column:h-auto column:min-h-14">
          <TileDrawing
            ref={drawing}
            def={def}
            size={DRAWING_SIZE}
            marks={marksFor(fitting, hovered, picked)}
          />
        </span>
        <span className="w-full text-left leading-tight">
          <span className="block font-medium">{name}</span>
          {/* In the strip, the pencil is next to it, and in the column there is enough room beside it. */}
          <span className="block pr-control text-ink-muted text-small column:pr-0">
            {MOTIF_NAMES[def.motif.kind]}
          </span>
        </span>
      </button>
      <div className="absolute right-1.5 bottom-1.5">
        <IconButton
          icon={Pencil}
          label={editMotifLabel(name)}
          side="right"
          aria-expanded={isEdited}
          onClick={() => editorStore.getState().showPanel({ kind: 'motif', def: def.id })}
        />
      </div>
    </li>
  );
});

function marksFor(
  fitting: readonly EdgeIndex[],
  hovered: EdgeIndex | null,
  picked: EdgeIndex | null,
): readonly EdgeMark[] {
  const looks = new Map<EdgeIndex, EdgeMark['look']>(fitting.map((edge) => [edge, 'joinable']));
  // A click joins the two, or only picks this one.
  if (hovered !== null) looks.set(hovered, looks.has(hovered) ? 'picked' : 'hover');
  if (picked !== null) looks.set(picked, 'picked');
  return [...looks].map(([edge, look]) => ({ edge, look }));
}
