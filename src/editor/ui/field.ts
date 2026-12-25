import { cva } from 'class-variance-authority';

/** The box that someone types into. */
export const fieldBox = cva(
  'h-control w-full rounded-control border border-field-line bg-popup px-2 text-field text-ink tabular-nums select-text focus:outline-2 focus:outline-accent focus:-outline-offset-1 data-disabled:border-line data-disabled:text-ink-disabled data-invalid:border-danger',
);

export const LABEL = 'font-medium text-body';
