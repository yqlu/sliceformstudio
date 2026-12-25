import { Tabs as Base } from '@base-ui/react/tabs';
import type { ReactNode } from 'react';

interface TabsProps<T extends string> {
  /** What there is to choose from, for screen readers. */
  readonly label: string;
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly className?: string;
  readonly tabs: readonly { readonly value: T; readonly label: string; readonly content: ReactNode }[];
}

/** Several ways to do the same thing, of which one is shown. */
export const Tabs = <T extends string>({ label, value, onChange, tabs, className }: TabsProps<T>) => (
  <Base.Root value={value} onValueChange={onChange} className={className}>
    <Base.List aria-label={label} activateOnFocus className="mb-4 flex gap-1 border-line border-b">
      {tabs.map((tab) => (
        <Base.Tab
          key={tab.value}
          value={tab.value}
          className="-mb-px h-control border-transparent border-b-2 px-3 font-medium text-ink-muted -outline-offset-2 transition-colors hover:text-ink data-active:border-accent data-active:text-ink"
        >
          {tab.label}
        </Base.Tab>
      ))}
    </Base.List>
    {tabs.map((tab) => (
      // The last one stays for another frame, for those who want to fade it out.
      <Base.Panel key={tab.value} value={tab.value} className="data-ending-style:hidden">
        {tab.content}
      </Base.Panel>
    ))}
  </Base.Root>
);
