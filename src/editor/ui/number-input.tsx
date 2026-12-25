import { type KeyboardEvent, useId, useState } from 'react';
import { type ParameterRange, snapToRange } from '../../core/model/parameterRange.ts';
import { fieldBox } from './field.ts';
import { readNumber } from './readNumber.ts';

export interface NumberInputProps {
  /** null if it stands for several things that have different values. */
  readonly value: number | null;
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
 * Enter and leaving the field take the nearest value in the range. The arrow keys go by the step of the range. A value from
 * outside the range is shown as it is.
 */
export function NumberInput({ value, onChange, range, unit, id, label, disabled = false }: NumberInputProps) {
  const errorId = useId();
  /** `value` is the one that the text led to. If there is another one by now, the text is out of date. */
  const [typed, setTyped] = useState<{ readonly text: string; readonly value: number | null } | null>(null);
  const text = typed && typed.value === value ? typed.text : null;
  const number = text === null ? value : readNumber(text);
  const isWrong = text !== null && text.trim() !== '' && number === null;

  const change = (next: number) => next !== value && onChange(next);
  const type = (next: string) => {
    const read = readNumber(next);
    const counts = read !== null && read >= range.min && read <= range.max;
    setTyped({ text: next, value: counts ? snapToRange(range, read) : value });
    if (counts) change(snapToRange(range, read));
  };
  const finish = () => {
    if (text === null || isWrong) return;
    setTyped(null);
    if (number !== null) change(snapToRange(range, number));
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const { key, shiftKey, currentTarget } = event;
    if (key === 'Enter') {
      finish();
      // Once the text is the one that was taken. Selecting it would bring the keyboard back if it went on by then.
      requestAnimationFrame(() => {
        if (document.activeElement === currentTarget) currentTarget.select();
      });
    }
    if (key === 'ArrowUp' || key === 'ArrowDown') {
      event.preventDefault();
      const by = range.step * (shiftKey ? 10 : 1) * (key === 'ArrowUp' ? 1 : -1);
      setTyped(null);
      change(snapToRange(range, (number ?? value ?? range.initial) + by));
    }
  };
  return (
    <div className="relative">
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        {...(id === undefined ? {} : { id })}
        aria-label={label}
        aria-invalid={isWrong}
        aria-describedby={isWrong ? errorId : undefined}
        disabled={disabled}
        placeholder={value === null ? 'Mixed' : undefined}
        value={text ?? (value === null ? '' : format(value))}
        onChange={({ currentTarget }) => type(currentTarget.value)}
        onBlur={finish}
        onKeyDown={onKeyDown}
        className={fieldBox({ className: unit ? 'pr-7 text-right' : 'text-right' })}
      />
      {unit && (
        <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-ink-muted">
          {unit}
        </span>
      )}
      <p
        id={errorId}
        aria-live="polite"
        className="absolute top-full right-0 z-10 mt-1 whitespace-nowrap rounded-control bg-danger text-on-accent text-small"
      >
        {isWrong && <span className="block px-2 py-1">Type a number like 0.5 or 12.</span>}
      </p>
    </div>
  );
}

/** With all the decimals that make a difference, which can be more than the range has steps for. */
const format = (value: number): string => String(Number(value.toFixed(4)));
