import { isAtStart } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import type { ModeKind } from '../store/mode.ts';

const MODES: readonly { readonly kind: ModeKind; readonly label: string }[] = [
  { kind: 'tiles', label: 'Tiles' },
  { kind: 'strips', label: 'Strips' },
];

/** The same design as tiles, or as the strips of paper that it is made of. */
export function ModeSwitch({ className = '' }: { readonly className?: string }) {
  const mode = useEditor((state) => state.mode.kind);
  const isDisabled = useEditor(isAtStart);
  return (
    <fieldset
      aria-label="What the canvas shows"
      disabled={isDisabled}
      className={`flex shrink-0 overflow-hidden rounded-control bg-pressed ${className}`}
    >
      {MODES.map(({ kind, label }) => (
        <button
          key={kind}
          type="button"
          aria-pressed={mode === kind}
          onClick={() => editorStore.getState().setMode(kind)}
          className="h-control flex-1 cursor-default rounded-control border-2 border-pressed px-3 font-medium text-ink-muted -outline-offset-2 transition-colors enabled:hover:text-ink disabled:text-ink-disabled aria-pressed:bg-popup aria-pressed:text-ink"
        >
          {label}
        </button>
      ))}
    </fieldset>
  );
}
