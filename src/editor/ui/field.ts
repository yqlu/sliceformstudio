import { cva } from 'class-variance-authority';

/** The box that someone types into. */
export const fieldBox = cva(
  'h-control w-full rounded-control border border-field-line bg-popup px-2 text-field text-ink tabular-nums select-text placeholder:text-ink-muted focus:outline-2 focus:outline-accent focus:-outline-offset-1 disabled:border-line disabled:text-ink-disabled data-disabled:border-line data-disabled:text-ink-disabled aria-invalid:border-danger data-invalid:border-danger',
);

/** Around several fields below each other. In one line each, they need less space between them. */
export const FIELDS = 'flex flex-col gap-4 max-column:gap-1';

export const LABEL = 'font-medium text-body';
export const HELP = 'text-ink-muted text-small';
