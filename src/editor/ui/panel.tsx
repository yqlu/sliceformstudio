import { X } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef } from 'react';
import { IconButton } from './icon-button.tsx';

interface PanelProps {
  readonly title: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
  /** What is wrong, right above the buttons. */
  readonly problem?: ReactNode;
  /** Buttons that stay at the bottom, the main one last. */
  readonly actions?: ReactNode;
}

/**
 * Beside the work and not in front of it. The keyboard goes into it when it opens and back when it closes. While the
 * keyboard is in it, Escape closes it.
 */
export function Panel({ title, onClose, children, problem, actions }: PanelProps) {
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const before = document.activeElement;
    panel.current?.focus();
    return () => {
      // If it isn't lost with the panel, someone has already put the keyboard elsewhere.
      const isLost = document.activeElement === null || document.activeElement === document.body;
      if (isLost && before instanceof HTMLElement) before.focus();
    };
  }, []);
  return (
    <section
      ref={panel}
      aria-labelledby={id}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) onClose();
      }}
      className="flex size-full min-h-0 flex-col outline-none"
    >
      <header className="flex items-center gap-2 border-line border-b py-2 pr-2 pl-4">
        <h2 id={id} className="flex-1 truncate font-semibold text-title">
          {title}
        </h2>
        <IconButton icon={X} label="Close" onClick={onClose} />
      </header>
      {/* A container for the variant `roomy`. */}
      {/* The keyboard goes to what is in it. Firefox would stop here first. */}
      <div tabIndex={-1} className="@container-size min-h-0 flex-1 overflow-y-auto p-4 outline-none">
        {children}
      </div>
      {actions && (
        <footer className="border-line border-t px-4 py-3">
          <div aria-live="polite">{problem && <div className="pb-3">{problem}</div>}</div>
          <div className="flex justify-end gap-2">{actions}</div>
        </footer>
      )}
    </section>
  );
}
