import { useEditor } from '../store/editorStore.ts';

/**
 * Says which design is on its way. Until it is there, the bar has the name of the one that is on the canvas, because that is
 * what Save saves. It isn't shown for the moment that opening takes on a fast connection.
 */
export function Opening() {
  const name = useEditor((state) => state.opening);
  if (name === null) return null;
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
      <p
        role="status"
        className="rounded-popup bg-popup px-4 py-2.5 shadow-popup transition-opacity delay-200 starting:opacity-0"
      >
        Opening “{name}”
      </p>
    </div>
  );
}
