import { Menu as Base } from '@base-ui/react/menu';
import { Check } from 'lucide-react';
import { type ReactElement, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Tooltip } from './tooltip.tsx';

const ITEM =
  'grid grid-cols-[1rem_1fr_auto] items-center gap-2 rounded-control px-2 py-1.5 outline-none pointer-coarse:py-3 data-highlighted:bg-hover data-disabled:text-ink-disabled';

interface MenuProps {
  /** The button that opens it. */
  readonly trigger: ReactElement;
  /** What the button is called, for its tooltip. */
  readonly name: string;
  readonly children: ReactNode;
  readonly align?: 'start' | 'end';
}

export function Menu({ trigger, name, children, align = 'start' }: MenuProps) {
  const [isOpen, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  // In a window of another width, as when someone turns a tablet, the button can be gone. Then so is its menu.
  useEffect(() => {
    const element = button.current;
    if (!isOpen || !element) return;
    const observer = new ResizeObserver(() => {
      if (element.getClientRects().length === 0) setOpen(false);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [isOpen]);
  return (
    <Base.Root open={isOpen} onOpenChange={setOpen}>
      <Tooltip text={name}>
        <Base.Trigger ref={button} render={trigger} />
      </Tooltip>
      <Base.Portal>
        <Base.Positioner sideOffset={4} align={align} className="z-20 outline-none">
          <Base.Popup className="max-h-(--available-height) min-w-48 overflow-y-auto rounded-popup bg-popup p-1 shadow-popup outline-none">
            {children}
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  );
}

interface MenuItemProps {
  readonly onSelect: () => void;
  readonly icon?: ReactNode;
  /** Its shortcut, for example Ctrl+Z. */
  readonly keys?: string | undefined;
  readonly disabled?: boolean;
  readonly children: ReactNode;
}

export const MenuItem = ({ onSelect, icon, keys, disabled = false, children }: MenuItemProps) => (
  <Base.Item className={ITEM} onClick={onSelect} disabled={disabled}>
    <span>{icon}</span>
    <span>{children}</span>
    {keys && <kbd className="pl-4 font-sans text-ink-muted">{keys}</kbd>}
  </Base.Item>
);

export const MenuLink = ({ href, children }: { readonly href: string; readonly children: ReactNode }) => (
  <Base.LinkItem className={ITEM} href={href}>
    <span />
    <span>{children}</span>
  </Base.LinkItem>
);

interface MenuSwitchProps {
  readonly isOn: boolean;
  readonly onChange: (isOn: boolean) => void;
  /** What it is good for. */
  readonly help: string;
  readonly children: ReactNode;
}

/** Something that is on or off. The menu stays open, so the change can be seen. */
export function MenuSwitch({ isOn, onChange, help, children }: MenuSwitchProps) {
  const id = useId();
  return (
    <Base.CheckboxItem
      className={ITEM}
      checked={isOn}
      onCheckedChange={onChange}
      aria-labelledby={`${id}-name`}
      aria-describedby={`${id}-help`}
    >
      <Base.CheckboxItemIndicator>
        <Check className="size-icon" aria-hidden />
      </Base.CheckboxItemIndicator>
      <span className="col-start-2">
        <span id={`${id}-name`}>{children}</span>
        <span id={`${id}-help`} className="block text-ink-muted text-small">
          {help}
        </span>
      </span>
    </Base.CheckboxItem>
  );
}

interface MenuChoiceProps<T extends string> {
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly options: readonly { readonly value: T; readonly name: string }[];
}

/** One of a few. The menu stays open here too. */
export const MenuChoice = <T extends string>({ value, onChange, options }: MenuChoiceProps<T>) => (
  <Base.RadioGroup value={value} onValueChange={onChange}>
    {options.map((option) => (
      <Base.RadioItem key={option.value} className={ITEM} value={option.value}>
        <Base.RadioItemIndicator>
          <Check className="size-icon" aria-hidden />
        </Base.RadioItemIndicator>
        <span className="col-start-2">{option.name}</span>
      </Base.RadioItem>
    ))}
  </Base.RadioGroup>
);

export const MenuSection = ({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) => (
  <Base.Group className="mt-1 border-line border-t pt-1 first:mt-0 first:border-t-0 first:pt-0">
    <Base.GroupLabel className="px-2 py-1 text-ink-muted text-small">{title}</Base.GroupLabel>
    {children}
  </Base.Group>
);
