import '../editor.css';
import { Field } from '@base-ui/react/field';
import { Scissors } from 'lucide-react';
import { type FormEvent, useMemo, useState } from 'react';
import { roundTo } from '../../core/geometry/numeric.ts';
import { fromMm } from '../../core/trace/paper.ts';
import type { StripLengths } from '../../core/trace/strip.ts';
import { parseStripInput } from '../../core/trace/stripInput.ts';
import { stripTotals } from '../../core/trace/stripTotals.ts';
import { Logo } from '../frame/Logo.tsx';
import { HOME, TYPED_STRIPS } from '../frame/pages.ts';
import { ADVICE_FOR_TYPED } from '../strips/template/problems.ts';
import { TemplateSheet } from '../strips/template/TemplateSheet.tsx';
import { savedMessage } from '../text/messages.ts';
import { typedStripMessage } from '../text/typedStripMessage.ts';
import { Button, buttonStyle } from '../ui/button.tsx';
import { fieldBox, LABEL } from '../ui/field.ts';
import { TooltipProvider } from '../ui/tooltip.tsx';
import { changeSettings, changeText, settingsNow, useTyped } from './typedStrips.ts';

/** A page of its own, for strips that someone has worked out without tiles and motifs. */
export default function TypedStrips() {
  const text = useTyped((state) => state.text);
  const settings = useTyped((state) => state.settings);
  const read = useMemo(() => parseStripInput(text), [text]);
  const [isOpen, setOpen] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const open = (event: FormEvent) => {
    event.preventDefault();
    setSaved(null);
    setOpen(read.ok);
  };
  return (
    <TooltipProvider>
      <div className="flex h-dvh flex-col overflow-y-auto">
        <header className="flex min-h-bar shrink-0 items-center border-line border-b px-1 column:px-2">
          <a href={HOME} className={buttonStyle({ look: 'quiet', className: 'font-semibold' })}>
            <Logo />
            Sliceform Studio
          </a>
        </header>
        <main className="mx-auto w-full max-w-dialog-wide p-4 column:py-8">
          <form onSubmit={open} className="flex flex-col gap-4">
            <h1 className="font-semibold text-heading">{TYPED_STRIPS.name}</h1>
            <Field.Root invalid={!read.ok} className="flex flex-col gap-1.5">
              <Field.Label className={LABEL}>Lengths</Field.Label>
              <Field.Description className="text-ink-muted">
                A list of strips. Each strip is a list of the parts between its folds, and each part is a list
                of the lengths between its slits.
              </Field.Description>
              <p className="text-ink-muted">
                1 is 1 mm on paper.{' '}
                <a
                  href="docs.html#jsonStripGen"
                  className="text-accent underline underline-offset-4 hover:text-accent-hover"
                >
                  See an example with a drawing in the docs
                </a>
              </p>
              <Field.Control
                value={text}
                onValueChange={(typed) => {
                  changeText(typed);
                  setSaved(null);
                }}
                render={<textarea />}
                spellCheck={false}
                autoComplete="off"
                className={fieldBox({ className: 'min-h-48 resize-y py-2' })}
              />
              <p aria-live="polite" className={read.ok ? undefined : 'text-danger'}>
                {read.ok ? whatWasRead(read.value) : typedStripMessage(read.error)}
              </p>
            </Field.Root>
            <div className="flex flex-wrap items-center gap-3">
              <Button look="main" type="submit" disabled={!read.ok}>
                <Scissors className="size-icon" aria-hidden />
                Cutting template
              </Button>
              <p aria-live="polite" className="min-w-0">
                {saved !== null && savedMessage('downloaded', saved)}
              </p>
            </div>
          </form>
        </main>
      </div>
      {isOpen && read.ok && (
        <TemplateSheet
          title="Cutting template: typed strips"
          strips={read.value.map((strip) => strip.map((part) => part.map(fromMm)))}
          settings={settings}
          onChange={changeSettings}
          settingsNow={settingsNow}
          advice={ADVICE_FOR_TYPED}
          fileName="strips"
          onSaved={setSaved}
          onClose={() => setOpen(false)}
        />
      )}
    </TooltipProvider>
  );
}

function whatWasRead(strips: readonly StripLengths[]): string {
  const { longestStrip, shortestSegment } = stripTotals(strips.map((lengths) => ({ lengths })));
  const mm = (length: number) => `${roundTo(length, 1)} mm`;
  const longest = strips.length === 1 ? '1 strip. It is' : `${strips.length} strips. The longest is`;
  const shortest = Number.isFinite(shortestSegment) ? `, the shortest distance ${mm(shortestSegment)}` : '';
  return `${longest} ${mm(longestStrip)}${shortest}.`;
}
