import { Field } from '@base-ui/react/field';
import type { Ref } from 'react';
import { fieldBox, LABEL } from '../ui/field.ts';

interface FileNameFieldProps {
  /** Without the ending. */
  readonly name: string;
  readonly onChange: (name: string) => void;
  /** What comes after the name, for example ".png". It is shown, but nobody has to type it. */
  readonly ending: string;
  /** What is wrong, in a sentence. */
  readonly error: string | null;
  readonly ref?: Ref<HTMLInputElement>;
}

export const FileNameField = ({ name, onChange, ending, error, ref }: FileNameFieldProps) => (
  <Field.Root invalid={error !== null} className="flex flex-col gap-1">
    <Field.Label className={LABEL}>Name</Field.Label>
    <div className="relative">
      <Field.Control
        ref={ref}
        value={name}
        onValueChange={onChange}
        onFocus={({ currentTarget }) => currentTarget.select()}
        spellCheck={false}
        autoComplete="off"
        className={fieldBox({ className: 'pr-12' })}
      />
      <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-ink-muted">
        {ending}
      </span>
    </div>
    {/* The message is read out when it appears. */}
    <div aria-live="polite">
      <Field.Error match={error !== null} className="text-danger">
        {error}
      </Field.Error>
    </div>
  </Field.Root>
);
