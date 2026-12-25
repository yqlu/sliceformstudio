import { Switch as Base } from '@base-ui/react/switch';

interface SwitchProps {
  readonly label: string;
  readonly isOn: boolean;
  readonly onChange: (isOn: boolean) => void;
  readonly disabled?: boolean;
}

export const Switch = ({ label, isOn, onChange, disabled = false }: SwitchProps) => (
  // biome-ignore lint/a11y/noLabelWithoutControl: the switch is a button inside the label
  <label className="flex min-h-control items-center justify-between gap-3">
    {label}
    <Base.Root
      checked={isOn}
      onCheckedChange={onChange}
      disabled={disabled}
      className="flex h-5 w-9 shrink-0 rounded-full bg-field-line p-0.5 transition-colors data-checked:bg-accent data-disabled:opacity-50"
    >
      <Base.Thumb className="size-4 rounded-full bg-popup transition-transform data-checked:translate-x-4" />
    </Base.Root>
  </label>
);
