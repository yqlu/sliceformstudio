import { Radio } from '@base-ui/react/radio';
import { RadioGroup as Base } from '@base-ui/react/radio-group';
import { useId } from 'react';
import { LABEL } from './field.ts';

interface RadioGroupProps<T extends string> {
  readonly label: string;
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly options: readonly { readonly value: T; readonly label: string }[];
}

export function RadioGroup<T extends string>({ label, value, onChange, options }: RadioGroupProps<T>) {
  const id = useId();
  return (
    <Base<T> aria-labelledby={id} value={value} onValueChange={onChange} className="flex flex-col">
      <div id={id} className={`mb-1 ${LABEL}`}>
        {label}
      </div>
      {options.map((option) => (
        // biome-ignore lint/a11y/noLabelWithoutControl: the radio button is inside the label
        <label key={option.value} className="flex min-h-7 items-center gap-2 pointer-coarse:min-h-control">
          <Radio.Root
            value={option.value}
            className="flex size-4 shrink-0 items-center justify-center rounded-full border border-field-line bg-popup data-checked:border-accent data-checked:bg-accent"
          >
            <Radio.Indicator className="size-1.5 rounded-full bg-on-accent" />
          </Radio.Root>
          {option.label}
        </label>
      ))}
    </Base>
  );
}
