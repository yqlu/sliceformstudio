import { type FormEvent, useEffect, useId, useMemo, useRef, useState } from 'react';
import { currentViewport } from '../canvas/Viewport.ts';
import { fileColor } from '../drawing/fileColors.ts';
import { shownMode } from '../drawing/shownMode.ts';
import { download } from '../files/download.ts';
import { fileNameFrom } from '../files/fileName.ts';
import { UNTITLED } from '../store/createEditorStore.ts';
import { shownDesign } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { savedMessage } from '../text/messages.ts';
import { stripViewOf } from '../tracing/stripView.ts';
import { Button } from '../ui/button.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { RadioGroup } from '../ui/radio-group.tsx';
import { FileNameField } from './FileNameField.tsx';
import { partInView, sizeWith, stripPicture, wholeDesign } from './picture.ts';
import { pngOf, svgAddress } from './png.ts';

/** px on the longer side. Printed with 300 px to an inch, the largest one is 54 cm long. */
const PNG_SIZES = { small: 800, medium: 1600, large: 3200, veryLarge: 6400 };
type PngSize = keyof typeof PNG_SIZES;
const PNG_NAMES: readonly (readonly [PngSize, string])[] = [
  ['small', 'Small'],
  ['medium', 'Medium'],
  ['large', 'Large'],
  ['veryLarge', 'Very large'],
];

interface Choices {
  readonly shows: 'all' | 'view';
  readonly format: PngSize | 'svg';
}
/** They are there again the next time. */
let lastChoices: Choices = { shows: 'all', format: 'medium' };

type Progress = 'choosing' | 'working' | 'noName' | 'tooLarge';

const close = () => editorStore.getState().showDialog(null);
/** Drawing keeps the browser busy, so what the dialog says about it has to be on the screen before. */
const nextPaint = () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve)));

/** Downloads what strip view shows as a picture. */
export function PictureDialog() {
  const strips = stripViewOf(useEditor(shownDesign));
  const title = useEditor((state) => state.fileName);
  const view = useEditor((state) => state.view);
  const [choices, setChoices] = useState(lastChoices);
  const [name, setName] = useState(fileNameFrom(title) || UNTITLED);
  const [progress, setProgress] = useState<Progress>('choosing');
  const field = useRef<HTMLInputElement>(null);
  const form = useId();
  const { shows, format } = choices;
  const ending = format === 'svg' ? '.svg' : '.png';
  // Like the canvas, also in dark mode. An SVG is mostly for something that has a ground of its own.
  const mode = shownMode();
  const hasGround = format !== 'svg';
  const canvasSize = currentViewport()?.size;
  const part = useMemo(
    () => (shows === 'view' && canvasSize ? partInView(view, canvasSize) : wholeDesign(strips)),
    [shows, canvasSize, view, strips],
  );
  const preview = useMemo(
    () =>
      part && stripPicture(strips, part, { title, size: sizeWith(PNG_SIZES.small, part), mode, hasGround }),
    [strips, part, title, mode, hasGround],
  );
  // The button for this is off as long as there are no strips.
  if (!part || !preview) return null;

  /** What was wrong isn't any more, but a picture that is being drawn still is. */
  const changed = () => setProgress((now) => (now === 'working' ? now : 'choosing'));
  const choose = (change: Partial<Choices>) => {
    lastChoices = { ...choices, ...change };
    setChoices(lastChoices);
    changed();
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const allowed = fileNameFrom(name.replace(/\.(png|svg)$/i, ''));
    if (!allowed) {
      setProgress('noName');
      field.current?.focus();
      return;
    }
    setProgress('working');
    const { dialog } = editorStore.getState();
    await nextPaint();
    const size = format === 'svg' ? null : sizeWith(PNG_SIZES[format], part);
    const picture = size
      ? await pngOf(
          stripPicture(strips, part, { title, size, mode, hasGround }),
          size,
          fileColor('canvas', mode),
        )
      : stripPicture(strips, part, { title, mode });
    // Whoever has closed the dialog in the meantime doesn't want it any more.
    if (editorStore.getState().dialog !== dialog) return;
    if (picture === null) {
      setProgress('tooLarge');
      return;
    }
    const file = `${allowed}${ending}`;
    download(file, picture);
    close();
    editorStore.getState().say(savedMessage('downloaded', file));
  };
  return (
    <Dialog
      title="Download picture"
      size="wide"
      onClose={close}
      // On a phone, the keyboard would cover the choices.
      {...(matchMedia('(pointer: coarse)').matches ? {} : { initialFocus: field })}
      actions={
        <>
          <div aria-live="polite" className="flex flex-1 items-center">
            {progress === 'working' && (
              // Not for the moment that most pictures take.
              <p className="text-ink-muted transition-opacity delay-200 starting:opacity-0">
                Drawing the picture…
              </p>
            )}
            {progress === 'tooLarge' && (
              <p className="text-danger">This picture is too large for your browser. Pick a smaller size.</p>
            )}
          </div>
          <Button onClick={close}>Cancel</Button>
          <Button
            look="main"
            type="submit"
            form={form}
            disabled={progress === 'working'}
            focusableWhenDisabled
          >
            Download
          </Button>
        </>
      }
    >
      <form id={form} onSubmit={save} className="grid gap-x-6 gap-y-4 column:grid-cols-2">
        <Preview svg={preview} />
        <div className="flex flex-col gap-4">
          <FileNameField
            ref={field}
            name={name}
            onChange={(typed) => {
              setName(typed);
              changed();
            }}
            ending={ending}
            error={progress === 'noName' ? 'Type a name for the picture.' : null}
          />
          <RadioGroup
            label="What it shows"
            value={shows}
            onChange={(next) => choose({ shows: next })}
            options={[
              { value: 'all', label: 'The whole design' },
              { value: 'view', label: 'What is in view' },
            ]}
          />
          <RadioGroup
            label="Format"
            value={format}
            onChange={(next) => choose({ format: next })}
            options={[
              ...PNG_NAMES.map(([value, label]) => {
                const { width, height } = sizeWith(PNG_SIZES[value], part);
                return { value, label: `${label} PNG, ${width} × ${height} px` };
              }),
              {
                value: 'svg',
                label: 'SVG',
                help: 'For drawing programs: sharp at every size, without a background',
              },
            ]}
          />
        </div>
      </form>
    </Dialog>
  );
}

/** The picture itself, only smaller. */
function Preview({ svg }: { readonly svg: string }) {
  const [address, setAddress] = useState<string | null>(null);
  useEffect(() => {
    const next = svgAddress(svg);
    setAddress(next);
    return () => URL.revokeObjectURL(next);
  }, [svg]);
  return (
    <div className="relative h-44 rounded-control bg-table column:h-auto">
      {/* As large as there is room for, whatever its proportions are. The frame shows where it ends. */}
      <div className="absolute inset-3 flex items-center justify-center">
        {address && <img src={address} alt="Preview" className="max-h-full max-w-full border border-line" />}
      </div>
    </div>
  );
}
