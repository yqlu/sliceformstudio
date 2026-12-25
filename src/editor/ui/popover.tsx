import { Popover as Base } from '@base-ui/react/popover';
import type { ReactNode } from 'react';

interface PopoverProps {
  /** For screen readers. */
  readonly label: string;
  /** It opens to the right of this. It stays there, also if what is behind it moves. */
  readonly beside: DOMRectReadOnly;
  /** The button that it belongs to. It can be another element after each change. */
  readonly trigger: () => HTMLElement | null;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

/**
 * Open for as long as it is rendered. Everything around it can still be used. Escape and a click elsewhere close it, and so
 * should its button. On a small screen it covers the lower part, so that the canvas stays in view.
 */
export const Popover = ({ label, beside, trigger, onClose, children }: PopoverProps) => (
  <Base.Root
    open
    onOpenChange={(_, { reason, event }) => {
      const isOnTrigger = event.target instanceof Node && trigger()?.contains(event.target);
      // Otherwise the click that follows would open it again.
      if (reason !== 'outside-press' || !isOnTrigger) onClose();
    }}
  >
    <Base.Portal>
      <Base.Positioner
        anchor={{ getBoundingClientRect: () => beside }}
        side="right"
        align="start"
        sideOffset={4}
        collisionPadding={8}
        className="z-20 outline-none max-column:fixed! max-column:inset-x-0! max-column:top-auto! max-column:bottom-0! max-column:transform-none!"
      >
        <Base.Popup
          // Not a dialog, where shortcuts such as undo would do nothing.
          role="group"
          aria-label={label}
          // After a click elsewhere, the keyboard is there already.
          finalFocus={(closedBy) => (closedBy === 'keyboard' ? trigger() : false)}
          className="max-h-[calc(100dvh-1rem)] overflow-y-auto rounded-popup bg-popup p-3 shadow-popup outline-none max-column:max-h-2/5 max-column:rounded-b-none"
        >
          {children}
        </Base.Popup>
      </Base.Positioner>
    </Base.Portal>
  </Base.Root>
);
