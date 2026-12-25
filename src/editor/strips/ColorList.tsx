import { editorStore, useEditor } from '../store/editorStore.ts';
import type { StripView } from './stripView.ts';
import { colorName, UNPAINTED } from './swatches.ts';

/** The colors of the design. The one that is pressed is the brush. */
export function ColorList({ view }: { readonly view: StripView }) {
  const brush = useEditor((state) => state.brush);
  return (
    <ul className="border-line border-b">
      {view.colors.map(({ color, strips }) => (
        <li key={color} className="border-line not-first:border-t">
          <button
            type="button"
            aria-pressed={brush === color}
            onClick={() => editorStore.getState().setBrush(color)}
            className="flex w-full items-center gap-2 p-3 text-left -outline-offset-2 aria-pressed:bg-accent-soft"
          >
            <span
              className="size-5 rounded-control border border-field-line [forced-color-adjust:none]"
              style={{ backgroundColor: color ?? UNPAINTED }}
            />
            <span className="flex-1">{colorName(color)}</span>
            <span className="text-ink-muted">{strips.length}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
