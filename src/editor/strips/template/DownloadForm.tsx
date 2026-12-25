import { Field } from '@base-ui/react/field';
import { type FormEvent, useRef, useState } from 'react';
import { fileNameFrom } from '../../files/fileName.ts';
import { Button } from '../../ui/button.tsx';
import { fieldBox, LABEL } from '../../ui/field.ts';
import type { Correction } from './correction.ts';

const ENDING = '.svg';

interface DownloadFormProps {
  /** Without the ending. */
  readonly initialName: string;
  /** The last one, unless something else has changed since. */
  readonly correction: Correction | null;
  readonly onDownload: (fileName: string) => void;
}

/**
 * The name of the file and the button that saves it, as does Enter in the name. Someone who types a number and presses the
 * button right away only leaves the field with that press. If the number changes then, nothing is saved before they have seen
 * the sheet with it. Nor is it while a field has something in it that isn't a number.
 */
export function DownloadForm({ initialName, correction, onDownload }: DownloadFormProps) {
  const [name, setName] = useState(initialName);
  const [isMissing, setMissing] = useState(false);
  const [toldAbout, setToldAbout] = useState<Correction | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const beforePress = useRef(correction);
  const onPress = () => {
    beforePress.current = correction;
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // The fields of the sheet are elsewhere in the dialog, and say themselves what is wrong.
    const dialog = event.currentTarget.closest('[role="dialog"]');
    const wrong = dialog?.querySelector<HTMLInputElement>('input[aria-invalid="true"]');
    if (wrong) return wrong.focus();
    if (correction && correction !== beforePress.current) {
      beforePress.current = correction;
      return setToldAbout(correction);
    }
    // Someone can type the ending too.
    const allowed = fileNameFrom(name.replace(/\.svg$/i, ''));
    if (allowed) return onDownload(allowed + ENDING);
    setMissing(true);
    field.current?.focus();
  };
  return (
    <form onSubmit={submit} onPointerDownCapture={onPress} onKeyDownCapture={onPress} className="flex-1">
      <Field.Root invalid={isMissing} className="flex flex-col gap-1">
        <Field.Label className={LABEL}>File name</Field.Label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Field.Control
              ref={field}
              value={name}
              onValueChange={(typed) => {
                setName(typed);
                setMissing(false);
              }}
              onFocus={({ currentTarget }) => currentTarget.select()}
              spellCheck={false}
              autoComplete="off"
              className={fieldBox({ className: 'pr-10' })}
            />
            <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-ink-muted">
              {ENDING}
            </span>
          </div>
          <Button look="main" type="submit">
            Download
          </Button>
        </div>
        <div aria-live="polite">
          <Field.Error match={isMissing} className="text-danger">
            Type a name for the file.
          </Field.Error>
          {correction && correction === toldAbout && (
            <p className="text-danger">{correction.message} If that is fine, press Download again.</p>
          )}
        </div>
      </Field.Root>
    </form>
  );
}
