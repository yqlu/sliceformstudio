import type { ComponentProps } from 'react';
import { MODES, type Mode, SHOWN_IN } from '../drawing/colorModes.ts';

export type DesignPictures = Readonly<Record<Mode, string>>;

interface DesignButtonProps extends Omit<ComponentProps<'button'>, 'className' | 'children'> {
  readonly name: string;
  /** A line at the bottom. */
  readonly about?: string;
  /** Leaves room for another button at the end of that line. */
  readonly hasRoom?: boolean;
  /** Their addresses. null if there are none, or none yet. */
  readonly pictures: DesignPictures | null;
}

/** A design to pick, with a picture of it. */
export const DesignButton = ({ name, about, hasRoom, pictures, ...button }: DesignButtonProps) => (
  <button
    type="button"
    className="flex size-full flex-col gap-1 text-balance rounded-control p-2 text-center transition-colors hover:bg-hover active:bg-pressed"
    {...button}
  >
    <span className="relative mb-1 aspect-4/3 w-full">
      {pictures &&
        MODES.map((mode) => (
          <img
            key={mode}
            src={pictures[mode]}
            alt=""
            loading="lazy"
            className={`absolute inset-0 size-full object-contain ${SHOWN_IN[mode]}`}
          />
        ))}
    </span>
    <span className="w-full break-words font-medium leading-tight">{name}</span>
    {about && (
      <span
        // What is before the text shrinks if there is little room, so that the text is in the middle or as close to it as possible.
        className={`mt-auto flex h-control items-center justify-center text-ink-muted text-small ${hasRoom ? 'whitespace-nowrap pr-control before:w-control' : ''}`}
      >
        {about}
      </span>
    )}
  </button>
);

/** As many next to each other as there is room for. */
export const DESIGN_GRID = 'grid grid-cols-[repeat(auto-fill,minmax(7.25rem,1fr))] gap-1';
