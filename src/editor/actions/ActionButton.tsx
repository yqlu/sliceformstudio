import type { ComponentProps } from 'react';
import { useEditor } from '../store/editorStore.ts';
import { IconButton } from '../ui/icon-button.tsx';
import { type Action, isPossible } from './action.ts';
import { keysLabel } from './keys.ts';

type ActionButtonProps = Omit<
  ComponentProps<typeof IconButton>,
  'label' | 'keys' | 'disabled' | 'onClick'
> & {
  readonly action: Action;
  /** If it says more than the name of the action. */
  readonly label?: string;
};

/** An icon with the action's name and shortcut in its tooltip. */
export function ActionButton({ action, label = action.label, ...props }: ActionButtonProps) {
  const isEnabled = useEditor((state) => isPossible(action, state));
  return (
    <IconButton
      label={label}
      keys={keysLabel(action)}
      disabled={!isEnabled}
      onClick={action.run}
      {...props}
    />
  );
}
