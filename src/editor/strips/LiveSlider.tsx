import { type ComponentProps, useLayoutEffect, useRef, useState } from 'react';
import { SliderField } from '../ui/slider-field.tsx';
import { LatestOnly } from './latestOnly.ts';

type LiveSliderProps = Omit<ComponentProps<typeof SliderField>, 'value'> & { readonly value: number };

/** For what can take longer than a frame to draw. The slider shows every value, but `onChange` doesn't get all of them. */
export function LiveSlider({ value, onChange, ...field }: LiveSliderProps) {
  const [steps] = useState(() => new LatestOnly());
  /** What `onChange` hasn't got yet. */
  const [ahead, setAhead] = useState<number | null>(null);
  /** For a step that has waited. It only knows the value from when it was made. */
  const current = useRef(value);
  useLayoutEffect(() => {
    current.current = value;
  }, [value]);
  const change = (next: number) => {
    setAhead(next);
    steps.take(() => {
      setAhead(null);
      // Unless something else has changed it in the meantime, such as undo.
      if (current.current === value) onChange(next);
    });
  };
  return <SliderField {...field} value={ahead ?? value} onChange={change} />;
}
