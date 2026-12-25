interface CheckboxProps {
  readonly label: string;
  readonly isOn: boolean;
  readonly onChange: (isOn: boolean) => void;
}

/** Without a visible label, for rows that say what they are about. */
export const Checkbox = ({ label, isOn, onChange }: CheckboxProps) => (
  <input
    type="checkbox"
    aria-label={label}
    checked={isOn}
    onChange={({ currentTarget }) => onChange(currentTarget.checked)}
    className="size-4 shrink-0 accent-accent pointer-coarse:size-6"
  />
);
