import { X } from 'lucide-react';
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
  /** Only where the palette is a column. On a phone, something else says it. */
  readonly forColumn?: boolean;
  /** For one that would stay for long. */
  readonly onClose?: () => void;
}

/** What to do next. Someone who uses the keyboard on the canvas sees the keys instead. */
export const NextStep = ({
  forMouse = false,
  needsRoom = false,
  forColumn = false,
  onClose,
  children,
}: NextStepProps) => (
  <p
    className={`${LINE} keyboard-on-canvas:hidden ${forMouse ? 'pointer-coarse:hidden' : ''} ${needsRoom ? 'not-roomy:hidden' : ''} ${forColumn ? 'max-column:hidden' : ''}`}
  >
    <span className={`${TEXT} ${onClose ? 'pr-0.5' : ''}`}>
      {children}
      {onClose && (
        <button
          type="button"
          aria-label="Close hint"
          onClick={onClose}
          // Fingers can also press a bit beside it.
          className="pointer-events-auto relative ml-1 inline-flex size-5 items-center justify-center rounded-control align-top transition-colors hover:bg-hover hover:text-ink active:bg-pressed pointer-coarse:after:absolute pointer-coarse:after:-inset-3"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      )}
    </span>
  </p>
);

/** For those who got here with the keyboard, where there is room for it. Screen readers read out the help of the canvas instead. */
export const KeysLine = ({ children }: HintProps) => (
  <p aria-hidden className={`${LINE} hidden roomy:keyboard-on-canvas:block`}>
    <span className={TEXT}>{children}</span>
  </p>
);
