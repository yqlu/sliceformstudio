import type { LucideIcon } from 'lucide-react';
import { useEditor } from '../store/editorStore.ts';
import { IconButton } from '../ui/icon-button.tsx';
import { type Action, isPossible } from './action.ts';
import { keysLabel } from './keys.ts';

interface ActionButtonProps {
  readonly action: Action;
  readonly icon: LucideIcon;
  readonly side?: 'top' | 'bottom';
}

/** An icon with the action's name and shortcut in its tooltip. */
export function ActionButton({ action, icon, side = 'bottom' }: ActionButtonProps) {
  const isEnabled = useEditor((state) => isPossible(action, state));
  return (
    <IconButton
      icon={icon}
      label={action.label}
      keys={keysLabel(action)}
      side={side}
      disabled={!isEnabled}
      onClick={action.run}
    />
  );
}
