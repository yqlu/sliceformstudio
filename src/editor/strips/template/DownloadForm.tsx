import { Field } from '@base-ui/react/field';
import { type FormEvent, useRef, useState } from 'react';
import { fileNameFrom } from '../../files/fileName.ts';
import { Button } from '../../ui/button.tsx';
import { fieldBox, LABEL } from '../../ui/field.ts';

const ENDING = '.svg';

interface DownloadFormProps {
  /** Without the ending. */
  readonly initialName: string;
  readonly onDownload: (fileName: string) => void;
}

/** The name of the file and the button that saves it, as does Enter in the name. */
export function DownloadForm({ initialName, onDownload }: DownloadFormProps) {
  const [name, setName] = useState(initialName);
  const [isMissing, setMissing] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    // Someone can type the ending too.
    const allowed = fileNameFrom(name.replace(/\.svg$/i, ''));
    if (allowed) return onDownload(allowed + ENDING);
    setMissing(true);
    field.current?.focus();
  };
  return (
    <form onSubmit={submit} className="flex-1">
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
        </div>
      </Field.Root>
    </form>
  );
}
