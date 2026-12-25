import { type KeyboardEvent, memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { TileDef } from '../../core/model/tile.ts';
import { offeredMotifs } from '../../core/pattern/parameters.ts';
import { TileDrawing } from '../drawing/TileDrawing.tsx';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { MOTIF_NAMES } from '../text/names.ts';
import type { DraftState, MotifDraft, MotifKind } from './draft.ts';
import { inferredExample } from './inferred.ts';

/** px */
const DRAWING_SIZE = 56;
const COLUMNS = 4;

const MOVES: Readonly<Record<string, number>> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -COLUMNS,
  ArrowDown: COLUMNS,
};

interface MotifChoiceProps {
  readonly draft: MotifDraft;
  readonly state: DraftState;
}

/**
 * All motifs that suit the tile, drawn in it. The canvas shows the one that someone points at or goes to with the arrow
 * keys. A click, Enter or the space bar keeps it.
 */
export function MotifChoice({ draft, state: { def, motif, tried } }: MotifChoiceProps) {
  const offersInfer = useEditor(({ switches }) => switches.inferredMotifs);
  const group = useRef<HTMLDivElement>(null);
  const infer = offersInfer || motif.kind === 'infer' || def.motif.kind === 'infer';
  const kinds: readonly MotifKind[] = [...offeredMotifs(def.shape, { infer }), 'none'];

  useLayoutEffect(() => {
    // On a phone, not all of them have room next to each other.
    group.current?.querySelector('[aria-checked=true]')?.scrollIntoView({ block: 'nearest' });
  }, []);

  const onKeyDown = (event: KeyboardEvent) => {
    const options = [...(group.current?.querySelectorAll<HTMLElement>('[role=radio]') ?? [])];
    const by = MOVES[event.key];
    if (by === undefined) return;
    event.preventDefault();
    const at = options.findIndex((option) => option.matches(':focus'));
    options[at + by]?.focus();
  };
  return (
    <div
      ref={group}
      role="radiogroup"
      aria-label="Motif"
      onKeyDown={onKeyDown}
      onPointerLeave={() => draft.tryOut(null)}
      onBlur={() => draft.tryOut(null)}
      className="-mx-4 flex gap-y-1 overflow-x-auto px-4 column:mx-0 column:grid column:grid-cols-4 column:px-0"
    >
      {kinds.map((kind) => (
        // biome-ignore lint/a11y/useSemanticElements: arrow keys would choose real radio buttons at once
        <button
          key={kind}
          type="button"
          role="radio"
          aria-checked={kind === motif.kind}
          tabIndex={kind === motif.kind ? 0 : -1}
          // Not on entering: the panel can open right under a mouse that nobody moves.
          onPointerMove={({ pointerType }) => pointerType !== 'touch' && draft.tryOut(kind)}
          onFocus={() => draft.tryOut(kind)}
          onClick={() => draft.choose(kind)}
          className="flex w-22 shrink-0 flex-col items-center gap-1 rounded-control border border-transparent pt-1.5 pb-1 transition-colors hover:bg-hover aria-checked:border-accent aria-checked:bg-accent-soft data-tried:bg-hover column:w-auto"
          data-tried={kind === tried?.kind || undefined}
        >
          <span className="flex h-14 items-center">
            {kind === 'infer' ? (
              <InferredDrawing def={def} />
            ) : (
              <MotifCard def={def} motif={draft.motifOf(kind)} />
            )}
          </span>
          <span className="text-small leading-tight tracking-tight">{MOTIF_NAMES[kind]}</span>
        </button>
      ))}
    </div>
  );
}

const MotifCard = memo(function MotifCard({
  def,
  motif,
}: Pick<TileDef, 'motif'> & { readonly def: TileDef }) {
  const drawn = useMemo(() => ({ ...def, motif }), [def, motif]);
  return <TileDrawing def={drawn} size={DRAWING_SIZE} />;
});

/** As it would be on one of the copies. That one stays the same, because finding it takes a while in a large design. */
function InferredDrawing({ def }: { readonly def: TileDef }) {
  const [strands] = useState(() => inferredExample(editorStore.getState().design, def));
  return <TileDrawing def={def} size={DRAWING_SIZE} strands={strands} />;
}
