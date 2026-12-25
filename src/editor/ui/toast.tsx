import { Toast as Base } from '@base-ui/react/toast';
import { CircleAlert, X } from 'lucide-react';
import { useEffect } from 'react';
import { IconButton } from './icon-button.tsx';

const manager = Base.createToastManager();

interface ToastsProps {
  /** The last thing to say. A new `id` says it again. */
  readonly notice: {
    readonly id: number;
    readonly tone: 'info' | 'error';
    readonly text: string;
  } | null;
}

/** Short messages below the top bar. Errors stay until someone closes them or something else is said. */
export function Toasts({ notice }: ToastsProps) {
  useEffect(() => {
    if (!notice) return;
    const isError = notice.tone === 'error';
    manager.add({
      id: 'notice',
      type: notice.tone,
      description: notice.text,
      timeout: isError ? 0 : 5000,
      priority: isError ? 'high' : 'low',
    });
  }, [notice]);
  return (
    <Base.Provider toastManager={manager} limit={1}>
      <Base.Portal>
        <Base.Viewport className="fixed inset-x-4 top-[calc(var(--spacing-bar)+0.75rem)] z-30 mx-auto w-auto max-w-dialog">
          <ToastList />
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
        <Base.Close render={<IconButton icon={X} label="Close message" />} />
      </Base.Content>
    </Base.Root>
  ));
