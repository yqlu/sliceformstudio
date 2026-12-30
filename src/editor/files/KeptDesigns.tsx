import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Design } from '../../core/model/design.ts';
import type { Mode } from '../drawing/colorModes.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { CANNOT_KEEP } from '../text/messages.ts';
import { timeAgo } from '../text/time.ts';
import { Button } from '../ui/button.tsx';
import { IconButton } from '../ui/icon-button.tsx';
import { claimedDesigns } from './claims.ts';
import { DESIGN_GRID, DesignButton, type DesignPictures } from './DesignButton.tsx';
import { bringBack, type KeptDesign, keptDesigns, removeKept } from './keptDesigns.ts';
import { openKept } from './openKept.ts';
import { pictureOf } from './picture.ts';
import { openText } from './readDesign.ts';

/** All designs in the storage of this browser as they are now, but not the one that is open here. */
export function useKeptDesigns(): readonly KeptDesign[] {
  const current = useEditor((state) => state.keptAs);
  const [designs] = useState(keptDesigns);
  return designs.filter(({ id }) => id !== current);
}

export function KeptDesigns({ designs }: { readonly designs: readonly KeptDesign[] }) {
  const [inUse, setInUse] = useState<ReadonlySet<string>>();
  useEffect(() => void claimedDesigns().then(setInUse), []);
  return (
    <ul className={`-mx-2 ${DESIGN_GRID}`}>
      {designs.map((kept) => (
        <KeptCard key={kept.id} kept={kept} isElsewhere={inUse?.has(kept.id)} />
      ))}
    </ul>
  );
}

interface KeptCardProps {
  readonly kept: KeptDesign;
  /** Whether another tab works on it and would store it again. undefined until that is known. */
  readonly isElsewhere: boolean | undefined;
}

function KeptCard({ kept, isElsewhere }: KeptCardProps) {
  const [isRemoved, setRemoved] = useState(false);
  const card = useRef<HTMLLIElement>(null);
  const pictures = usePictures(kept);
  const change = (remove: boolean) => {
    if (remove) removeKept(kept.id);
    else if (!bringBack(kept)) return editorStore.getState().say(CANNOT_KEEP, 'error');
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
            about={isElsewhere ? 'Open in another tab' : timeAgo(kept.changedAt)}
            hasRoom={!isElsewhere}
            pictures={pictures}
            onClick={() => void openKept(kept)}
          />
          {isElsewhere === false && (
            <div className="absolute right-1 bottom-2">
              <IconButton icon={X} label={`Remove “${kept.name}”`} onClick={() => change(true)} />
            </div>
          )}
        </>
      )}
    </li>
  );
}

/** Drawn from the design, so that nothing but the design has to be stored. */
function usePictures({ text }: KeptDesign): DesignPictures | null {
  const [pictures, setPictures] = useState<DesignPictures | null>(null);
  useEffect(() => {
    let isGone = false;
    void openText(text).then((opened) => {
      if (isGone || !opened?.ok) return;
      const [light, dark] = [addressOf(opened.value, 'light'), addressOf(opened.value, 'dark')];
      if (light && dark) setPictures({ light, dark });
    });
    return () => {
      isGone = true;
    };
  }, [text]);
  return pictures;
}

function addressOf(design: Design, mode: Mode): string | null {
  const svg = pictureOf(design, mode);
  return svg && `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
