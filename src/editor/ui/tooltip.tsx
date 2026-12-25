import { Tooltip as Base } from '@base-ui/react/tooltip';
import type { ReactElement, ReactNode } from 'react';

/** Once one tooltip was shown, the next ones come without delay. */
export const TooltipProvider = ({ children }: { readonly children: ReactNode }) => (
  <Base.Provider delay={500}>{children}</Base.Provider>
);

interface TooltipProps {
  readonly text: string;
  /** For example Ctrl+Z. */
  readonly keys?: string | undefined;
  readonly side?: 'top' | 'right' | 'bottom' | 'left' | undefined;
  /** What it belongs to. It needs a name of its own, because screen readers don't read tooltips. */
  readonly children: ReactElement;
}

export const Tooltip = ({ text, keys, side = 'bottom', children }: TooltipProps) => (
  <Base.Root>
    <Base.Trigger render={children} />
    <Base.Portal>
      <Base.Positioner side={side} sideOffset={6} className="z-20">
        <Base.Popup className="flex items-center gap-2 rounded-control bg-ink px-2 py-1 text-on-accent text-small transition-opacity data-ending-style:opacity-0 data-starting-style:opacity-0">
          {text}
          {keys && <kbd className="font-sans opacity-75">{keys}</kbd>}
        </Base.Popup>
      </Base.Positioner>
    </Base.Portal>
  </Base.Root>
);
