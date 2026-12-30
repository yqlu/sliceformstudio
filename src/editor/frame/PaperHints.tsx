import { endLiftHint, useLiftHint } from '../strips/liftHint.ts';
import { KeysLine, NextStep } from '../ui/hint.tsx';

/** On a phone, what can be lifted is said above the list, see StripsColumn. */
export function PaperHints() {
  const isNeeded = useLiftHint();
  return (
    <>
      {isNeeded && (
        <NextStep forColumn onClose={endLiftHint}>
          Select a color or strip in the list to lift it up.
        </NextStep>
      )}
      <KeysLine>The arrow keys rotate it, and + and − zoom.</KeysLine>
    </>
  );
}
