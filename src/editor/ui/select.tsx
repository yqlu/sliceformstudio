import { Select as Base } from '@base-ui/react/select';
import { Check, ChevronDown } from 'lucide-react';
import { fieldBox, LABEL } from './field.ts';

interface SelectProps<T extends string> {
  readonly label: string;
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly options: readonly { readonly value: T; readonly label: string }[];
  readonly disabled?: boolean;
}

export const Select = <T extends string>({
  label,
  value,
  onChange,
  options,
  disabled = false,
}: SelectProps<T>) => (
  <Base.Root<T>
    items={options}
    value={value}
    disabled={disabled}
    onValueChange={(next) => next !== null && onChange(next)}
  >
    <div className="flex flex-col gap-1">
      <Base.Label className={LABEL}>{label}</Base.Label>
      <Base.Trigger className={fieldBox({ className: 'flex items-center justify-between gap-2' })}>
        <Base.Value />
        <Base.Icon>
          <ChevronDown className="size-icon text-ink-muted" aria-hidden />
        </Base.Icon>
      </Base.Trigger>
    </div>
    <Base.Portal>
      <Base.Positioner sideOffset={4} alignItemWithTrigger={false} className="z-20 outline-none">
        <Base.Popup className="max-h-(--available-height) min-w-(--anchor-width) overflow-y-auto rounded-popup bg-popup p-1 shadow-popup outline-none">
          <Base.List>
            {options.map((option) => (
              <Base.Item
                key={option.value}
                value={option.value}
                className="grid cursor-default grid-cols-[1rem_1fr] items-center gap-2 rounded-control px-2 py-1.5 outline-none pointer-coarse:py-3 data-highlighted:bg-hover"
              >
                <Base.ItemIndicator>
                  <Check className="size-icon" aria-hidden />
                </Base.ItemIndicator>
                <Base.ItemText className="col-start-2">{option.label}</Base.ItemText>
              </Base.Item>
            ))}
          </Base.List>
        </Base.Popup>
      </Base.Positioner>
    </Base.Portal>
  </Base.Root>
);
