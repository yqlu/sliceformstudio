import { KeysLine, NextStep } from '../ui/hint.tsx';

export const PaperHints = () => (
  <>
    <NextStep needsRoom>
      <span className="pointer-coarse:hidden">Drag to rotate, right-drag to pan, scroll to zoom.</span>
      <span className="hidden pointer-coarse:inline">Drag to rotate, use two fingers to pan and zoom.</span>
    </NextStep>
    <KeysLine>The arrow keys rotate it, and + and − zoom.</KeysLine>
  </>
);
