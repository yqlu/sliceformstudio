import { useEditor } from '../store/editorStore.ts';
import { whenNeeded } from './whenNeeded.tsx';

const Toasts = whenNeeded(async () => (await import('../ui/toast.tsx')).Toasts);

/** Shows what the editor says. Loaded when it says something for the first time. */
export function Notices() {
  const notice = useEditor((state) => state.notice);
  return notice && <Toasts notice={notice} />;
}
