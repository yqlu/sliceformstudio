import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { LABEL } from './field.ts';

interface DisclosureProps {
  readonly title: string;
  /** What is set in there, so that nobody has to open it to find out. */
  readonly summary: string;
  readonly isOpen: boolean;
  readonly onToggle: (isOpen: boolean) => void;
  readonly children: ReactNode;
}

/** Settings that few people need, behind a line that says what they are set to. */
export const Disclosure = ({ title, summary, isOpen, onToggle, children }: DisclosureProps) => (
  <details
    open={isOpen}
    onToggle={({ currentTarget }) => currentTarget.open !== isOpen && onToggle(currentTarget.open)}
    className="group border-line border-t"
  >
    <summary className="-mx-2 my-1 flex min-h-control list-none items-center gap-1.5 rounded-control px-2 transition-colors hover:bg-hover">
      <ChevronRight className="size-icon shrink-0 text-ink-muted group-open:rotate-90" aria-hidden />
      <span className={LABEL}>{title}</span>
      <span className="min-w-0 flex-1 truncate text-right text-ink-muted group-open:invisible">
        {summary}
      </span>
    </summary>
    <div className="flex flex-col gap-4 pt-1 pb-4">{children}</div>
  </details>
);
