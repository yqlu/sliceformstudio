import { useLayoutEffect } from 'react';
import { pickedStripOf } from '../../store/editorState.ts';
import { useEditor } from '../../store/editorStore.ts';
import { type ShownStrip, stripKey } from '../../tracing/stripView.ts';
import { endHighlight, highlight } from '../highlights.ts';
import { useKeyboardOnCanvas } from '../keyboardFocus.ts';

/** The mark of the strip that the keyboard went to, if it is one of these. It is only there while the keys work on it. */
export function PickedStrip({ strips }: { readonly strips: readonly ShownStrip[] }) {
  const picked = useEditor(pickedStripOf);
  const isOnCanvas = useKeyboardOnCanvas();
  const strip = picked && isOnCanvas && strips.find(({ key }) => key === stripKey(picked));
  return strip && <PickedMark strip={strip} />;
}

function PickedMark({ strip: { key, drawn } }: { readonly strip: ShownStrip }) {
  const brush = useEditor((state) => state.brush);
  // As if the mouse were there. Not again when the strip gets another color, because that is what has to be seen then.
  useLayoutEffect(() => {
    highlight({ kind: 'paint', strip: key, color: brush });
    return () => endHighlight('paint');
  }, [key, brush]);
  return (
    <>
      {/* The line of the strip itself covers the middle of these, and gets thicker with the zoom. */}
      <g className="fill-none">
        {/* This line has the color of the canvas, and sets the blue one off from other blue strips. */}
        <path
          d={drawn.path}
          className="stroke-canvas [stroke-width:calc(var(--screen-px)*10+var(--strip-line-width))]"
        />
        <path
          d={drawn.path}
          className="stroke-accent [stroke-width:calc(var(--screen-px)*6+var(--strip-line-width))]"
        />
      </g>
      {/* On top of the line, which would cover a thin strip. */}
      <use href={`#${stripPathId(key)}`} />
    </>
  );
}

export const stripPathId = (key: string): string => `strip-${key}`;
