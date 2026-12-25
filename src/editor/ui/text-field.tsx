import { Field } from '@base-ui/react/field';
import type { ComponentProps } from 'react';
import { fieldBox, LABEL } from './field.ts';

interface TextFieldProps
  extends Pick<
    ComponentProps<'input'>,
    'placeholder' | 'autoFocus' | 'spellCheck' | 'autoComplete' | 'onBlur' | 'onFocus' | 'ref'
  > {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** What is wrong, in a sentence. It takes the place of the help text. */
  readonly error?: string | null;
  readonly help?: string;
}

export const TextField = ({ label, value, onChange, error, help, ...input }: TextFieldProps) => (
  <Field.Root invalid={Boolean(error)} className="flex flex-col gap-1">
    <Field.Label className={LABEL}>{label}</Field.Label>
    <Field.Control value={value} onValueChange={onChange} className={fieldBox()} {...input} />
    {help && !error && <Field.Description className="text-ink-muted">{help}</Field.Description>}
    {/* The message is read out when it appears. */}
    <div aria-live="polite">
      <Field.Error match={Boolean(error)} className="text-danger">
        {error}
      </Field.Error>
    </div>
  </Field.Root>
);
