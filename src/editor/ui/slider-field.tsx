import { Slider } from '@base-ui/react/slider';
import { useId } from 'react';
import { type ParameterRange, snapToRange } from '../../core/model/parameterRange.ts';
import { HELP, LABEL } from './field.ts';
import { NumberInput, type NumberInputProps } from './number-input.tsx';

interface SliderFieldProps extends Pick<NumberInputProps, 'refusal' | 'onCorrected'> {
  readonly label: string;
  readonly unit?: string;
  /** null if it stands for several things that have different values. */
  readonly value: number | null;
  readonly range: ParameterRange;
  /** While dragging too. */
  readonly onChange: (value: number) => void;
  /** What the number means, in a few words. Phones have no room for it. */
  readonly help?: string | undefined;
  /** What is special about the value that it has now. It takes the place of the help text, and phones show it too. */
  readonly note?: string | undefined;
  readonly disabled?: boolean;
}

/** On a phone, all of it is in one line, so that several of them are in sight below the canvas. */
export function SliderField({
  label,
  unit,
  value,
  range,
  onChange,
  help,
  note,
  refusal,
  onCorrected,
  disabled = false,
}: SliderFieldProps) {
  const id = useId();
  const isMixed = value === null;
  const isFixed = range.min >= range.max;
  // A value from outside the range can still be brought back into it.
  const isDisabled = disabled || (isFixed && value === range.min);
  return (
    <div className="grid grid-cols-[1fr_5rem] items-center gap-x-2 gap-y-1 max-column:grid-cols-[5.75rem_1fr_5rem]">
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      {/* Lower than the line, or the boxes of several lines would touch. */}
      <div className="max-column:col-start-3 max-column:row-start-1 max-column:pointer-coarse:my-1 max-column:pointer-coarse:[--spacing-control:2.25rem]">
        <NumberInput
          id={id}
          unit={unit}
          value={value}
          range={range}
          onChange={onChange}
          refusal={refusal}
          onCorrected={onCorrected}
          disabled={isDisabled}
        />
      </div>
      {!isFixed && (
        <Slider.Root
          className="col-span-2 max-column:col-span-1 max-column:col-start-2 max-column:row-start-1"
          // The slider keeps to its range by itself, without telling anyone.
          value={value ?? range.initial}
          min={range.min}
          max={range.max}
          step={range.step}
          largeStep={range.step * 10}
          disabled={disabled}
          onValueChange={(next) => {
            const snapped = snapToRange(range, next);
            if (snapped !== value) onChange(snapped);
          }}
        >
          <Slider.Control className="flex h-6 touch-none items-center px-2 pointer-coarse:h-control">
            <Slider.Track className="h-1 w-full rounded-full bg-pressed forced-colors:border">
              {!isMixed && (
                <Slider.Indicator className="rounded-full bg-accent data-disabled:bg-ink-disabled" />
              )}
              <Slider.Thumb
                aria-label={label}
                {...(isMixed ? { 'aria-valuetext': 'Mixed' } : {})}
                className={`size-4 rounded-full border-2 bg-popup has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent has-[:focus-visible]:outline-offset-2 data-disabled:border-ink-disabled pointer-coarse:size-6 ${isMixed ? 'border-field-line' : 'border-accent'}`}
              />
            </Slider.Track>
          </Slider.Control>
        </Slider.Root>
      )}
      {(note || help) && (
        <p className={`col-span-full ${HELP} ${note ? 'max-column:pb-1' : 'max-column:hidden'}`}>
          {note || help}
        </p>
      )}
    </div>
  );
}
