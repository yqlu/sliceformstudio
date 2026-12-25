import { Toast as Base } from '@base-ui/react/toast';
import { CircleAlert, X } from 'lucide-react';
import { useEffect } from 'react';
import { Button } from './button.tsx';
import { IconButton } from './icon-button.tsx';

const manager = Base.createToastManager();
/** There is only one at a time. */
const ID = 'notice';

interface ToastsProps {
  /** The last thing to say. Another object says it again. */
  readonly notice: {
    readonly tone: 'info' | 'error';
    readonly text: string;
    readonly action?: { readonly label: string; readonly run: () => void } | undefined;
  };
  /** Classes that say where they go from left to right, if that isn't the whole window. */
  readonly area: string;
}

/** Short messages below the top bar. Errors and offers stay until someone closes them or something else is said. */
export function Toasts({ notice, area }: ToastsProps) {
  useEffect(() => {
    const { tone, text, action } = notice;
    const isError = tone === 'error';
    manager.add({
      id: ID,
      type: tone,
      description: text,
      timeout: isError || action ? 0 : 5000,
      priority: isError ? 'high' : 'low',
      actionProps: action && {
        children: action.label,
        onClick: () => {
          manager.close(ID);
          action.run();
        },
      },
    });
  }, [notice]);
  return (
    <Base.Provider toastManager={manager} limit={1}>
      <Base.Portal>
        {/* In front of dialogs, but behind an open menu. */}
        <Base.Viewport className={`fixed inset-x-0 top-[calc(var(--spacing-bar)+0.75rem)] z-15 px-4 ${area}`}>
          <div className="relative mx-auto max-w-dialog">
            <ToastList />
          </div>
        </Base.Viewport>
      </Base.Portal>
    </Base.Provider>
  );
}

const ToastList = () =>
  Base.useToastManager().toasts.map((toast) => (
    <Base.Root
      key={toast.id}
      toast={toast}
      className="absolute inset-x-0 top-0 rounded-popup bg-popup shadow-popup transition-opacity data-ending-style:opacity-0 data-starting-style:opacity-0"
    >
      <Base.Content className="flex items-start gap-2.5 py-2 pr-2 pl-3">
        {toast.type === 'error' && (
          <CircleAlert className="mt-2 size-icon shrink-0 text-danger" aria-hidden />
        )}
        <Base.Description className="flex-1 self-center py-1 select-text" />
        <Base.Action render={<Button look="plain" />} />
        <Base.Close render={<IconButton icon={X} label="Close message" />} />
      </Base.Content>
    </Base.Root>
  ));
