import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { download } from '../files/download.ts';
import { fileNameFrom } from '../files/fileName.ts';
import { UNTITLED } from '../store/createEditorStore.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { savedMessage } from '../text/messages.ts';
import type { PictureShows, PictureWatch } from '../tracing/shownPaper.ts';
import { Button } from '../ui/button.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { RadioGroup } from '../ui/radio-group.tsx';
import { FileNameField } from './FileNameField.tsx';
import { type Size, sizeWith } from './picture.ts';

/** px on the longer side. Printed with 300 px to an inch, the largest one is 54 cm long. */
const PNG_SIZES = { small: 800, medium: 1600, large: 3200, veryLarge: 6400 };
type PngSize = keyof typeof PNG_SIZES;
export const pngSize = (size: PngSize, { width, height }: Size): Size =>
  sizeWith(PNG_SIZES[size], { left: 0, top: 0, right: width, bottom: height });
const PNG_NAMES: readonly (readonly [PngSize, string])[] = [
  ['small', 'Small'],
  ['medium', 'Medium'],
  ['large', 'Large'],
  ['veryLarge', 'Very large'],
];

export interface Choices {
  readonly shows: PictureShows;
  readonly format: PngSize | OwnFormat['value'];
}
/** What only one of the modes has, besides PNG */
interface OwnFormat {
  readonly value: 'svg' | 'obj';
  readonly label: string;
  readonly help: string;
  readonly ending: string;
  /** It has everything, also what isn't in view. */
  readonly isWhole: boolean;
}
export const SVG: OwnFormat = {
  value: 'svg',
  label: 'SVG',
  help: 'For drawing programs: sharp at every size, without a background',
  ending: '.svg',
  isWhole: false,
};
export const OBJ: OwnFormat = {
  value: 'obj',
  label: 'OBJ, in a ZIP file',
  help: 'For 3D modelling: each strip is an object, without the table',
  ending: '.zip',
  isWhole: true,
};
const isPng = (format: Choices['format']): format is PngSize => format in PNG_SIZES;
type Progress = 'choosing' | 'working' | 'noName' | 'tooLarge';

const close = () => editorStore.getState().showDialog(null);
/** Drawing keeps the browser busy, so what the dialog says about it has to be on the screen before. */
const nextPaint = () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve)));

interface PictureFormProps {
  readonly choices: Choices;
  readonly onChoose: (change: Partial<Choices>) => void;
  /** Its proportions are those of the picture. */
  readonly part: Size;
  /** The same words as on the button that opens it */
  readonly title: string;
  readonly own: OwnFormat;
  readonly preview: ReactNode;
  /** `size` is null for the format of its own. `name` is that of the file, without an ending. Gives null if it is too large. */
  readonly draw: (size: Size | null, name: string, watch: PictureWatch) => Promise<Blob | string | null>;
}

/** The dialog for pictures, whatever they show. */
export function PictureForm({ choices, onChoose, title, part, own, preview, draw }: PictureFormProps) {
  const fileName = useEditor((state) => state.fileName);
  const [name, setName] = useState(fileNameFrom(fileName) || UNTITLED);
  const [progress, setProgress] = useState<Progress>('choosing');
  /** Of a picture that is being drawn, from 0 to 1, if it says so */
  const [share, setShare] = useState<number | null>(null);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  const field = useRef<HTMLInputElement>(null);
  const form = useId();
  const { shows } = choices;
  // The other mode may have left one that isn't there in this one.
  const format = isPng(choices.format) || choices.format === own.value ? choices.format : 'medium';
  const isOwn = format === own.value;
  const ending = isOwn ? own.ending : '.png';
  /** What was wrong isn't any more, but a picture that is being drawn still is. */
  const changed = () => setProgress((now) => (now === 'working' ? now : 'choosing'));
  const choose = (change: Partial<Choices>) => {
    onChoose(change);
    changed();
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const allowed = fileNameFrom(name.replace(/\.(png|svg|zip|obj)$/i, ''));
    if (!allowed) {
      setProgress('noName');
      field.current?.focus();
      return;
    }
    setProgress('working');
    const { dialog } = editorStore.getState();
    await nextPaint();
    setShare(null);
    stop.current = new AbortController();
    const watch = { signal: stop.current.signal, onProgress: setShare };
    const picture = await draw(isPng(format) ? pngSize(format, part) : null, allowed, watch);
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
      title={title}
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
                {/* Not for screen readers, which would read out each step. */}
                {share !== null && <span aria-hidden> {Math.floor(share * 100)}%</span>}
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
            Export
          </Button>
        </>
      }
    >
      <form id={form} onSubmit={save} className="grid gap-x-6 gap-y-4 column:grid-cols-2">
        {preview}
        <div className="flex flex-col gap-4">
          <FileNameField
            ref={field}
            name={name}
            onChange={(typed) => {
              setName(typed);
              changed();
            }}
            ending={ending}
            error={progress === 'noName' ? 'Type a name for the file.' : null}
          />
          <RadioGroup
            label="What it shows"
            value={isOwn && own.isWhole ? 'all' : shows}
            onChange={(next) => choose({ shows: next })}
            options={[
              { value: 'all', label: 'The whole design' },
              ...(isOwn && own.isWhole ? [] : [{ value: 'view' as const, label: 'What is in view' }]),
            ]}
          />
          <RadioGroup
            label="Format"
            value={format}
            onChange={(next) => choose({ format: next })}
            options={[
              ...PNG_NAMES.map(([value, label]) => {
                const { width, height } = pngSize(value, part);
                return {
                  value,
                  label: `${label} PNG, ${width} × ${height} px`,
                };
              }),
              own,
            ]}
          />
        </div>
      </form>
    </Dialog>
  );
}

/** A picture, only smaller. */
export function Preview({ picture }: { readonly picture: Blob | null }) {
  const [address, setAddress] = useState<string | null>(null);
  useEffect(() => {
    if (!picture) return;
    const next = URL.createObjectURL(picture);
    setAddress(next);
    return () => URL.revokeObjectURL(next);
  }, [picture]);
  return (
    <div className="relative h-44 rounded-control bg-table column:h-auto">
      {/* As large as there is room for, whatever its proportions are. The frame shows where it ends. */}
      <div className="absolute inset-3 flex items-center justify-center">
        {address && <img src={address} alt="Preview" className="max-h-full max-w-full border border-line" />}
      </div>
    </div>
  );
}
