import { CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { roundTo } from '../../../core/geometry/numeric.ts';
import type { StripSettings } from '../../../core/model/design.ts';
import type { StripOnSheet } from '../../../core/trace/cutTemplate.ts';
import { mmOnPaper } from '../../../core/trace/paper.ts';
import type { StripLengths } from '../../../core/trace/strip.ts';
import { stripTotals } from '../../../core/trace/stripTotals.ts';
import { type Advice, fittingMessage, problemMessage, problemsOf } from './problems.ts';

interface ProblemsProps {
  readonly strips: readonly StripOnSheet[];
  readonly settings: StripSettings;
  readonly advice: Advice;
}

/** What doesn't work out, and what to do about it. If all is well, it says that in the same place, so that less moves. */
export function Problems({ strips, settings, advice }: ProblemsProps) {
  const problems = problemsOf(strips, settings);
  return (
    <div role="status">
      {problems.length === 0 && <p className="text-ink-muted">{fittingMessage(strips.length)}</p>}
      {problems.map((problem) => (
        <p key={problem.kind} className="flex gap-1.5">
          <CircleAlert className="mt-px size-icon shrink-0 text-danger" aria-hidden />
          {problemMessage(problem, strips.length, advice)}
        </p>
      ))}
    </div>
  );
}

interface NumbersProps {
  readonly strips: readonly StripLengths[];
  readonly settings: StripSettings;
  /** More entries. */
  readonly children?: ReactNode;
}

/** What someone wants to know before they cut, as it will be on paper. */
export function Numbers({ strips, settings, children }: NumbersProps) {
  const { longestStrip, shortestSegment } = stripTotals(strips.map((lengths) => ({ lengths })));
  const onPaper = (length: number) => roundTo(mmOnPaper(length, settings), 1);
  const inMm = (length: number) => (length > 0 && Number.isFinite(length) ? mm(onPaper(length)) : '–');
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-2 column:grid-cols-[auto_auto_auto_1fr]">
      <NumberEntry name="Strips">{strips.length}</NumberEntry>
      <NumberEntry name="Longest strip">{inMm(longestStrip)}</NumberEntry>
      <NumberEntry name="Shortest distance between cuts">{inMm(shortestSegment)}</NumberEntry>
      {children}
    </dl>
  );
}

/** Never on two lines. */
export const mm = (value: number): string => `${value}\u00a0mm`;

export const NumberEntry = ({ name, children }: { readonly name: string; readonly children: ReactNode }) => (
  <div>
    <dt className="text-ink-muted text-small">{name}</dt>
    <dd className="font-medium tabular-nums select-text">{children}</dd>
  </div>
);
