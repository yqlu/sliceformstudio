import { lazy, Suspense } from 'react';
import { useEditor } from '../store/editorStore.ts';
import { loadPart } from './loadPart.ts';

const Toasts = lazy(() => loadPart(import('../ui/toast.tsx').then((part) => part.Toasts)));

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
