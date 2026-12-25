import { Radio } from '@base-ui/react/radio';
import { RadioGroup as Base } from '@base-ui/react/radio-group';
import { useId } from 'react';
import { HELP, LABEL } from './field.ts';

interface RadioGroupProps<T extends string> {
  readonly label: string;
  /** null if it stands for several things that have different values. */
  readonly value: T | null;
  readonly onChange: (value: T) => void;
  readonly options: readonly { readonly value: T; readonly label: string; readonly help?: string }[];
}

export function RadioGroup<T extends string>({ label, value, onChange, options }: RadioGroupProps<T>) {
  const id = useId();
  return (
    <Base<T | null>
      aria-labelledby={id}
      value={value}
      onValueChange={(next) => next !== null && onChange(next)}
      className="flex flex-col"
    >
      <div id={id} className={`mb-1 ${LABEL}`}>
        {label}
        {value === null && <span className="font-normal text-ink-muted"> (mixed)</span>}
      </div>
      {options.map((option) => (
        // biome-ignore lint/a11y/noLabelWithoutControl: the radio button is inside the label
        <label
          key={option.value}
          className="flex min-h-7 items-center gap-2 py-0.5 pointer-coarse:min-h-control"
        >
          <Radio.Root
            value={option.value}
            className="flex size-4 shrink-0 items-center justify-center rounded-full border border-field-line bg-popup data-checked:border-accent data-checked:bg-accent"
          >
            <Radio.Indicator className="size-1.5 rounded-full bg-on-accent forced-colors:border-3" />
          </Radio.Root>
          <span>
            {option.label}
            {option.help && <span className={`block ${HELP}`}>{option.help}</span>}
          </span>
        </label>
      ))}
    </Base>
  );
}
