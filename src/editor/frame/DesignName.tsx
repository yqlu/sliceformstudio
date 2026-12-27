import { useEffect, useRef } from 'react';
import { fileNameFrom } from '../files/fileName.ts';
import { hasNothing, hasUnsavedChanges } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';

/** The name of the design, which is also what its file is called, and what happens to changes that aren't in a file. */
export function DesignName() {
  const isWaiting = useEditor((state) => hasNothing(state) && state.opening !== null);
  const name = useEditor((state) => state.fileName);
  const hasChanges = useEditor(hasUnsavedChanges);
  const isKept = useEditor((state) => state.keptAs !== null && !state.cannotKeep);
  return (
    <div className="@container relative flex h-full min-w-0 flex-1 items-center gap-2 px-1 column:px-3">
      {/* What is on its way isn't what Save would save. */}
      {!isWaiting && <NameField name={name} />}
      {/* Below the name where it would take the room that the name needs, as on phones. */}
      {hasChanges && (
        <span className="pointer-events-none shrink-0 text-ink-muted text-small @max-3xs:absolute @max-3xs:bottom-1 @max-3xs:left-3.25 column:@max-3xs:left-5.25 @max-3xs:leading-none @max-3xs:peer-focus:invisible">
          {isKept ? (
            <>
              Saved<span className="@max-3xs:sr-only"> in this browser</span>
            </>
          ) : (
            'Not saved'
          )}
        </span>
      )}
    </div>
  );
}

function NameField({ name }: { readonly name: string }) {
  const field = useRef<HTMLInputElement>(null);
  const show = (text: string) => {
    if (field.current) field.current.value = text;
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: what someone types stays until the name is another one
  useEffect(() => show(name), [name]);
  const rename = (typed: string) => {
    const allowed = fileNameFrom(typed) || name;
    show(allowed);
    if (allowed !== name) editorStore.getState().rename(allowed);
  };
  return (
    <input
      ref={field}
      aria-label="Name of the design"
      defaultValue={name}
      spellCheck={false}
      autoComplete="off"
      onBlur={({ currentTarget }) => rename(currentTarget.value)}
      onKeyDown={({ key, currentTarget }) => {
        if (key === 'Escape') show(name);
        if (key === 'Escape' || key === 'Enter') currentTarget.blur();
      }}
      className="peer field-sizing-content h-control min-w-0 max-w-full select-text text-ellipsis rounded-control border border-transparent px-2 text-field transition-colors hover:border-line hover:bg-popup focus:bg-popup"
    />
  );
}
