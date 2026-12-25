import { type FormEvent, type KeyboardEvent, useId, useState } from 'react';
import { type ParameterRange, snapToRange } from '../../core/model/parameterRange.ts';
import { fieldBox } from './field.ts';
import { readNumber } from './readNumber.ts';

export interface NumberInputProps {
  /** null if it stands for several things that have different values. */
  readonly value: number | null;
  /** Called with values in the range only. */
  readonly onChange: (value: number) => void;
  readonly range: ParameterRange;
  /**
   * What to say if someone goes on with anything else than a number that the range has. It then stays as it is, and the
   * form that the field is in can't be submitted. Without this, the nearest value in the range takes its place.
   */
  readonly refusal?: string | undefined;
  /** Called after `onChange` if the nearest value in the range has taken the place of a number outside of it. */
  readonly onCorrected?: ((value: number) => void) | undefined;
  /** Shown after the number, for example ° or px. */
  readonly unit?: string | undefined;
  readonly id?: string;
  readonly label?: string;
  readonly disabled?: boolean;
}

interface Typed {
  readonly text: string;
  /** The one that the text led to. If there is another one by now, the text is out of date. */
  readonly value: number | null;
  /** Someone has left the field or wants to go on. */
  readonly isFinished?: boolean;
}

/**
 * While someone types, the text is left alone, and numbers outside the range don't count yet: on the way to 45, there is a 4.
 * Enter and leaving the field take the nearest value in the range. The arrow keys go by the step of the range. A value from
 * outside the range is shown as it is.
 */
export function NumberInput(props: NumberInputProps) {
  const { value, onChange, range, refusal, onCorrected, unit, id, label, disabled = false } = props;
  const errorId = useId();
  const [typed, setTyped] = useState<Typed | null>(null);
  const text = typed && typed.value === value ? typed.text : null;
  const number = text === null ? value : readNumber(text);
  const isNoNumber = text !== null && text.trim() !== '' && number === null;
  const isRefused =
    refusal !== undefined && text !== null && (number === null || snapToRange(range, number) !== number);
  const isWrong = isNoNumber || (isRefused && typed?.isFinished === true);

  const change = (next: number) => next !== value && onChange(next);
  const type = (next: string) => {
    const read = readNumber(next);
    const counts =
      read !== null && isInside(range, read) && (refusal === undefined || snapToRange(range, read) === read);
    setTyped({ text: next, value: counts ? snapToRange(range, read) : value });
    if (counts) change(snapToRange(range, read));
  };
  const finish = () => {
    if (text === null || isNoNumber) return;
    setTyped(isRefused ? { text, value, isFinished: true } : null);
    if (isRefused || number === null) return;
    const nearest = snapToRange(range, number);
    change(nearest);
    if (!isInside(range, number)) onCorrected?.(nearest);
  };
  const onInvalid = (event: FormEvent<HTMLInputElement>) => {
    // Instead of what the browser would say.
    event.preventDefault();
    finish();
    event.currentTarget.focus();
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
        ref={(input) => input?.setCustomValidity(isRefused ? refusal : '')}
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
        onInvalid={onInvalid}
        className={fieldBox({ className: `text-right ${unit ? (unit.length > 1 ? 'pr-9' : 'pr-7') : ''}` })}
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
        {isWrong && <span className="block px-2 py-1">{refusal ?? 'Type a number like 0.5 or 12.'}</span>}
      </p>
    </div>
  );
}

const isInside = ({ min, max }: ParameterRange, value: number): boolean => value >= min && value <= max;

/** With all the decimals that make a difference, which can be more than the range has steps for. */
const format = (value: number): string => String(Number(value.toFixed(4)));
