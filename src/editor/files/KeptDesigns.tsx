import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { newId, useEditor } from '../store/editorStore.ts';
import { timeAgo } from '../text/time.ts';
import { Button } from '../ui/button.tsx';
import { IconButton } from '../ui/icon-button.tsx';
import { DESIGN_GRID, DesignButton } from './DesignButton.tsx';
import { type KeptDesign, keepDesign, keptDesigns, removeKept } from './keptDesigns.ts';
import { openKept } from './openKept.ts';
import { pictureOf } from './picture.ts';
import { loadReader } from './readDesign.ts';

/** All designs in the storage of this browser as they are now, but not the one that is open here. */
export function useKeptDesigns(): readonly KeptDesign[] {
  const current = useEditor((state) => state.keptAs);
  const [designs] = useState(keptDesigns);
  return designs.filter(({ id }) => id !== current);
}

export const KeptDesigns = ({ designs }: { readonly designs: readonly KeptDesign[] }) => (
  <ul className={`-mx-2 ${DESIGN_GRID}`}>
    {designs.map((kept) => (
      <KeptCard key={kept.id} kept={kept} />
    ))}
  </ul>
);

function KeptCard({ kept }: { readonly kept: KeptDesign }) {
  const [isRemoved, setRemoved] = useState(false);
  const card = useRef<HTMLLIElement>(null);
  const picture = usePicture(kept);
  const change = (remove: boolean) => {
    if (remove) removeKept(kept.id);
    else keepDesign(kept);
    setRemoved(remove);
    // The button that was just pressed is about to go away.
    requestAnimationFrame(() => card.current?.querySelector('button')?.focus());
  };
  return (
    <li ref={card} className="relative">
      {isRemoved ? (
        <div className="flex size-full flex-col items-center justify-center gap-2 p-2 text-center text-ink-muted">
          Removed “{kept.name}”<Button onClick={() => change(false)}>Undo</Button>
        </div>
      ) : (
        <>
          <DesignButton
            name={kept.name}
            about={timeAgo(kept.changedAt)}
            picture={picture}
            onClick={() => void openKept(kept)}
          />
          <div className="absolute right-1 bottom-2">
            <IconButton icon={X} label={`Remove “${kept.name}”`} onClick={() => change(true)} />
          </div>
        </>
      )}
    </li>
  );
}

/** Drawn from the design, so that nothing but the design has to be stored. */
function usePicture({ text }: KeptDesign): string | null {
  const [picture, setPicture] = useState<string | null>(null);
  useEffect(() => {
    let isGone = false;
    void loadReader().then((reader) => {
      const design = isGone ? undefined : reader?.openDesign(text, newId);
      const svg = design?.ok ? pictureOf(design.value) : null;
      if (svg) setPicture(`data:image/svg+xml,${encodeURIComponent(svg)}`);
    });
    return () => {
      isGone = true;
    };
  }, [text]);
  return picture;
}
