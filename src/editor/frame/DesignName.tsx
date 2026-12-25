import { useEffect, useRef } from 'react';
import { fileNameFrom } from '../files/fileName.ts';
import { hasUnsavedChanges } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';

/** The name of the design, which is also what its file is called, and what happens to changes that aren't in a file. */
export function DesignName() {
  const isOpening = useEditor((state) => state.opening !== null);
  const name = useEditor((state) => state.opening ?? state.fileName);
  const state = useEditor((now) => {
    if (!hasUnsavedChanges(now)) return null;
    return now.keptAs === null || now.cannotKeep ? 'Not saved' : 'Kept in this browser';
  });
  const field = useRef<HTMLInputElement>(null);
  const show = (text: string) => {
    if (field.current) field.current.value = text;
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: what someone types stays until the name is another one
  useEffect(() => show(name), [name]);
  const rename = (typed: string) => {
    if (isOpening) return;
    const allowed = fileNameFrom(typed) || name;
    show(allowed);
    if (allowed !== name) editorStore.getState().rename(allowed);
  };
  return (
    <div className="flex min-w-0 flex-1 items-center justify-center gap-2 px-1 column:px-3">
      <input
        ref={field}
        aria-label="Name of the design"
        defaultValue={name}
        readOnly={isOpening}
        spellCheck={false}
        autoComplete="off"
        onBlur={({ currentTarget }) => rename(currentTarget.value)}
        onKeyDown={({ key, currentTarget }) => {
          if (key === 'Escape') show(name);
          if (key === 'Escape' || key === 'Enter') currentTarget.blur();
        }}
        className="field-sizing-content h-control min-w-0 max-w-full select-text text-ellipsis rounded-control border border-transparent px-2 text-center text-field transition-colors hover:not-read-only:border-line hover:not-read-only:bg-popup focus:bg-popup"
      />
      {state && <span className="hidden shrink-0 text-ink-muted text-small column:inline">{state}</span>}
    </div>
  );
}
