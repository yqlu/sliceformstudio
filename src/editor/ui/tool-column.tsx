import type { ReactNode } from 'react';
import { Button } from './button.tsx';

interface ToolColumnProps {
  readonly title: string;
  readonly onDone: () => void;
  readonly children?: ReactNode;
}

/** What a tool has beside the canvas. It takes the place of the palette, and "Done" brings that back. */
export const ToolColumn = ({ title, onDone, children }: ToolColumnProps) => (
  <section
    aria-label={title}
    className="flex h-2/5 shrink-0 flex-col border-line border-t bg-table column:h-auto column:w-palette column:border-t-0 column:border-r"
  >
    <header className="flex shrink-0 items-center justify-between border-line border-b p-2 pl-3">
      <h2 className="font-semibold">{title}</h2>
      <Button look="quiet" onClick={onDone}>
        Done
      </Button>
    </header>
    <div className="scrollbar-thin flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>
  </section>
);
