import { NumberField as Base } from '@base-ui/react/number-field';
import { useState } from 'react';
import { type ParameterRange, snapToRange } from '../../core/model/parameterRange.ts';
import { fieldBox } from './field.ts';

export interface NumberInputProps {
  readonly value: number;
  /** Called with values in the range only. */
  readonly onChange: (value: number) => void;
  readonly range: ParameterRange;
  /** Shown after the number, for example ° or px. */
  readonly unit?: string | undefined;
  readonly id?: string;
  readonly label?: string;
  readonly disabled?: boolean;
}

/**
 * While someone types, the text is left alone, and numbers outside the range don't count yet: on the way to 45, there is a 4.
 * Enter and leaving the field take the nearest value in the range. The arrow keys go by the step of the range.
 */
export function NumberInput({ value, onChange, range, unit, id, label, disabled = false }: NumberInputProps) {
  const [typed, setTyped] = useState<number | null>(null);
  const change = (next: number) => next !== value && onChange(next);
  const finish = (next: number | null) => {
    setTyped(null);
    if (next !== null) change(snapToRange(range, next));
  };
  const decimals = String(range.step).split('.')[1]?.length ?? 0;
  return (
    <Base.Root
      className="relative"
      {...(id === undefined ? {} : { id })}
      value={typed ?? value}
      min={range.min}
      max={range.max}
      step={range.step}
      largeStep={range.step * 10}
      allowOutOfRange
      disabled={disabled}
      format={{ maximumFractionDigits: decimals, useGrouping: false }}
      onValueChange={(next, { reason }) => {
        const isTyping = reason === 'input-change' || reason === 'input-clear' || reason === 'input-paste';
        if (!isTyping) return finish(next);
        setTyped(next);
        if (next !== null && next >= range.min && next <= range.max) change(snapToRange(range, next));
      }}
      onValueCommitted={finish}
    >
      <Base.Input
        className={fieldBox({ className: unit ? 'pr-7 text-right' : 'text-right' })}
        aria-label={label}
        onKeyDown={({ key, currentTarget }) => {
          if (key !== 'Enter') return;
          // Leaving the field is what takes the value and writes it out.
          currentTarget.blur();
          currentTarget.select();
        }}
      />
      {unit && (
        <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-ink-muted">
          {unit}
        </span>
      )}
    </Base.Root>
  );
}
