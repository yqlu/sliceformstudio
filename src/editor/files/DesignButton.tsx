import type { ComponentProps } from 'react';

interface DesignButtonProps extends Omit<ComponentProps<'button'>, 'className' | 'children'> {
  readonly name: string;
  /** A line at the bottom. There is room for another button next to it. */
  readonly about?: string;
  /** Its address. null if there is none, or none yet. */
  readonly picture: string | null;
}

/** A design to pick, with a picture of it. */
export const DesignButton = ({ name, about, picture, ...button }: DesignButtonProps) => (
  <button
    type="button"
    className="flex size-full flex-col gap-1 rounded-control p-2 text-left transition-colors hover:bg-hover active:bg-pressed"
    {...button}
  >
    <span className="relative mb-1 aspect-4/3 w-full">
      {picture !== null && (
        <img src={picture} alt="" loading="lazy" className="absolute inset-0 size-full object-contain" />
      )}
    </span>
    <span className="w-full break-words font-medium leading-tight">{name}</span>
    {about && (
      <span className="mt-auto flex h-control items-center pr-control text-ink-muted text-small">
        {about}
      </span>
    )}
  </button>
);

/** As many next to each other as there is room for. */
export const DESIGN_GRID = 'grid grid-cols-[repeat(auto-fill,minmax(7.25rem,1fr))] gap-1';
