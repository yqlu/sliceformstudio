import { Slider } from '@base-ui/react/slider';
import { useId } from 'react';
import { type ParameterRange, snapToRange } from '../../core/model/parameterRange.ts';
import { LABEL } from './field.ts';
import { NumberInput } from './number-input.tsx';

interface SliderFieldProps {
  readonly label: string;
  /** Shown after the number, for example ° or px. */
  readonly unit?: string;
  readonly value: number;
  readonly range: ParameterRange;
  /** While dragging too. */
  readonly onChange: (value: number) => void;
  readonly disabled?: boolean;
}

export function SliderField({ label, unit, value, range, onChange, disabled = false }: SliderFieldProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <label htmlFor={id} className={`flex-1 ${LABEL}`}>
          {label}
        </label>
        <div className="w-18">
          <NumberInput id={id} value={value} range={range} onChange={onChange} disabled={disabled} />
        </div>
        {unit && <span className="w-4 text-ink-muted">{unit}</span>}
      </div>
      <Slider.Root
        value={value}
        min={range.min}
        max={range.max}
        step={range.step}
        disabled={disabled}
        onValueChange={(next) => {
          const snapped = snapToRange(range, next);
          if (snapped !== value) onChange(snapped);
        }}
      >
        <Slider.Control className="flex h-6 touch-none items-center px-2 pointer-coarse:h-control">
          <Slider.Track className="h-1 w-full rounded-full bg-pressed">
            <Slider.Indicator className="rounded-full bg-accent data-disabled:bg-ink-disabled" />
            <Slider.Thumb
              aria-label={label}
              className="size-4 rounded-full border-2 border-accent bg-popup has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent has-[:focus-visible]:outline-offset-2 data-disabled:border-ink-disabled pointer-coarse:size-6"
            />
          </Slider.Track>
        </Slider.Control>
      </Slider.Root>
    </div>
  );
}
