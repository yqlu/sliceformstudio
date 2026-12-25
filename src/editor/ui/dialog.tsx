import { Dialog as Base } from '@base-ui/react/dialog';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { IconButton } from './icon-button.tsx';

interface DialogProps {
  readonly title: string;
  readonly description?: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
  /** Buttons at the bottom right, the main one last. */
  readonly actions?: ReactNode;
}

/** Open for as long as it is rendered. Escape and a click outside close it. */
export const Dialog = ({ title, description, onClose, children, actions }: DialogProps) => (
  <Base.Root open onOpenChange={(isOpen) => !isOpen && onClose()}>
    <Base.Portal>
      <Base.Backdrop className="fixed inset-0 z-10 bg-backdrop" />
      <Base.Popup className="fixed top-1/2 left-1/2 z-10 flex max-h-[calc(100dvh-2rem)] w-dialog max-w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-popup bg-popup shadow-popup outline-none">
        <header className="flex items-start gap-2 py-3 pr-2 pl-4">
          <div className="min-w-0 flex-1 pt-1.5">
            <Base.Title className="font-semibold text-title">{title}</Base.Title>
            {description && (
              <Base.Description className="mt-1 text-ink-muted">{description}</Base.Description>
            )}
          </div>
          <Base.Close render={<IconButton icon={X} label="Close" />} />
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">{children}</div>
        {actions && (
          <footer className="flex justify-end gap-2 border-line border-t px-4 py-3">{actions}</footer>
        )}
      </Base.Popup>
    </Base.Portal>
  </Base.Root>
);
