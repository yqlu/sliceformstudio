import { lazy, Suspense } from 'react';
import { useEditor } from '../store/editorStore.ts';

const Toasts = lazy(async () => ({ default: (await import('../ui/toast.tsx')).Toasts }));

/** Shows what the editor says. Loaded when it says something for the first time. */
export function Notices() {
  const notice = useEditor((state) => state.notice);
  return (
    notice && (
      <Suspense>
        <Toasts notice={notice} />
      </Suspense>
    )
  );
}
