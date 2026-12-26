import { isAtStart } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { type ModeKind, SHOWN_IN } from '../store/mode.ts';

const MODES: readonly { readonly kind: ModeKind; readonly label: string }[] = [
  { kind: 'tiles', label: 'Tiles' },
  { kind: 'strips', label: 'Strips' },
];

/** The same design as tiles, or as the strips of paper that it is made of. A click also leaves a tool. */
export function ModeSwitch({ className = '' }: { readonly className?: string }) {
  const shown = useEditor(({ mode }) => SHOWN_IN[mode.kind]);
  const isDisabled = useEditor(isAtStart);
  return (
    <fieldset
      aria-label="What the canvas shows"
      disabled={isDisabled}
      className={`flex shrink-0 overflow-hidden rounded-control bg-switch ${className}`}
    >
      {MODES.map(({ kind, label }) => (
        <button
          key={kind}
          type="button"
          aria-pressed={shown === kind}
          onClick={() => editorStore.getState().setMode(kind)}
          className="h-control flex-1 rounded-control border-2 border-switch px-3 font-medium text-ink-muted -outline-offset-2 transition-colors enabled:hover:text-ink disabled:text-ink-disabled aria-pressed:bg-switch-on aria-pressed:text-ink"
        >
          {label}
        </button>
      ))}
    </fieldset>
  );
}
