import { Button as BaseButton } from '@base-ui/react/button';
import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';

export const buttonStyle = cva(
  'inline-flex h-control shrink-0 cursor-default items-center justify-center gap-1.5 rounded-control font-medium text-body whitespace-nowrap transition-colors data-disabled:text-ink-disabled',
  {
    variants: {
      look: {
        /** The one thing that a dialog or a page is for. */
        main: 'bg-accent px-3 text-on-accent hover:not-data-disabled:bg-accent-hover data-disabled:bg-pressed data-disabled:text-ink-muted',
        plain:
          'border border-field-line bg-popup px-3 hover:not-data-disabled:bg-hover active:not-data-disabled:bg-pressed',
        /** In bars, where a frame around each button would be too much. */
        quiet:
          'px-2.5 hover:not-data-disabled:bg-hover active:not-data-disabled:bg-pressed data-popup-open:bg-pressed',
        icon: 'w-control aria-expanded:bg-pressed hover:not-data-disabled:bg-hover active:not-data-disabled:bg-pressed data-popup-open:bg-pressed',
      },
    },
    defaultVariants: { look: 'plain' },
  },
);

type ButtonProps = Omit<ComponentProps<typeof BaseButton>, 'className'> &
  VariantProps<typeof buttonStyle> & { readonly className?: string };

export const Button = ({ look, className, ...props }: ButtonProps) => (
  <BaseButton className={buttonStyle({ look, className })} {...props} />
);
