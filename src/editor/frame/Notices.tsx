import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Notice } from '../store/editorState.ts';
import { useEditor } from '../store/editorStore.ts';
import { Button } from '../ui/button.tsx';

export const loadToasts = async () => (await import('../ui/toast.tsx')).Toasts;
type Toasts = Awaited<ReturnType<typeof loadToasts>>;

/** Over the canvas, so that messages never cover what is beside it, and in front of dialogs, but behind an open menu. */
const placeOf = (hasPanel: boolean): string =>
  `fixed inset-x-0 top-[calc(var(--spacing-header)+0.75rem)] z-15 px-4 ${
    hasPanel ? 'column:left-panel wide:left-palette wide:right-panel' : 'column:left-palette'
  }`;

/** Shows what the editor says. */
export function Notices() {
  const notice = useEditor((state) => state.notice);
  const place = placeOf(useEditor((state) => state.panel !== null));
  /** null while they are on their way, and without them if they didn't arrive. */
  const [loaded, setLoaded] = useState<{ readonly Toasts: Toasts | null } | null>(null);
  // `whenNeeded` can't do this, because it says something itself if a part is missing.
  useEffect(() => {
    if (!notice) return;
    loadToasts().then(
      (Toasts) => setLoaded({ Toasts }),
      () => setLoaded((before) => before ?? { Toasts: null }),
    );
  }, [notice]);
  if (!notice || !loaded) return null;
  const { Toasts } = loaded;
  return Toasts ? (
    <Toasts notice={notice} place={place} />
  ) : (
    <PlainNotice key={notice.id} notice={notice} place={place} />
  );
}

/** For as long as the toasts can't be loaded. */
function PlainNotice({
  notice: { text, action },
  place,
}: {
  readonly notice: Notice;
  readonly place: string;
}) {
  const [isClosed, setClosed] = useState(false);
  if (isClosed) return null;
  return (
    <div className={place}>
      <div
        role="alert"
        className="mx-auto flex max-w-dialog items-center gap-2 rounded-popup bg-popup p-2 pl-3 shadow-popup"
      >
        <p className="flex-1 select-text">{text}</p>
        {action && (
          <Button
            onClick={() => {
              setClosed(true);
              action.run();
            }}
          >
            {action.label}
          </Button>
        )}
        <Button look="icon" aria-label="Close message" onClick={() => setClosed(true)}>
          <X className="size-icon" aria-hidden />
        </Button>
      </div>
    </div>
  );
}
