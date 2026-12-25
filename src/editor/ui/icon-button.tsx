import type { LucideIcon } from 'lucide-react';
import type { ComponentProps } from 'react';
import { Button } from './button.tsx';
import { Tooltip } from './tooltip.tsx';

type IconButtonProps = Omit<ComponentProps<typeof Button>, 'children' | 'look' | 'aria-label'> & {
  readonly icon: LucideIcon;
  /** Says what the button does, in the tooltip and to screen readers. */
  readonly label: string;
  /** Its shortcut, for example Ctrl+Z. */
  readonly keys?: string | undefined;
  readonly side?: ComponentProps<typeof Tooltip>['side'];
};

/** For a disabled button too, someone can find out what it would do. */
export const IconButton = ({ icon: Icon, label, keys, side, ...props }: IconButtonProps) => (
  <Tooltip text={label} keys={keys} side={side}>
    <Button look="icon" aria-label={label} focusableWhenDisabled {...props}>
      <Icon className="size-icon" aria-hidden />
    </Button>
  </Tooltip>
);
