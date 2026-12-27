import type { ReactNode } from 'react';

/** Above the bars, and it doesn't catch the pointer. */
const LINE = 'basis-full text-balance text-center text-ink-muted';
const TEXT = 'inline-block rounded-control bg-canvas/95 px-2 py-0.5';

interface HintProps {
  readonly children: ReactNode;
}

interface NextStepProps extends HintProps {
  /** Fingers can't do it. */
  readonly forMouse?: boolean;
  /** Shown only where it leaves something of the canvas. */
  readonly needsRoom?: boolean;
}

/** What to do next. Someone who uses the keyboard on the canvas sees the keys instead. */
export const NextStep = ({ forMouse = false, needsRoom = false, children }: NextStepProps) => (
  <p
    className={`${LINE} keyboard-on-canvas:hidden ${forMouse ? 'pointer-coarse:hidden' : ''} ${needsRoom ? 'not-roomy:hidden' : ''}`}
  >
    <span className={TEXT}>{children}</span>
  </p>
);

/** For those who got here with the keyboard, where there is room for it. Screen readers read out the help of the canvas instead. */
export const KeysLine = ({ children }: HintProps) => (
  <p aria-hidden className={`${LINE} hidden roomy:keyboard-on-canvas:block`}>
    <span className={TEXT}>{children}</span>
  </p>
);
