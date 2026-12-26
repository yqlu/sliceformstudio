interface CheckboxProps {
  readonly label: string;
  readonly isOn: boolean;
  /** It stands for several things, and only some of them are on. */
  readonly isMixed?: boolean;
  readonly onChange: (isOn: boolean) => void;
}

/** Without a visible label, for rows that say what they are about. */
export const Checkbox = ({ label, isOn, isMixed = false, onChange }: CheckboxProps) => (
  <input
    ref={(input) => {
      if (input) input.indeterminate = isMixed;
    }}
    type="checkbox"
    aria-label={label}
    checked={isOn}
    onChange={({ currentTarget }) => onChange(currentTarget.checked)}
    className="size-4 shrink-0 accent-accent pointer-coarse:size-6"
  />
);
