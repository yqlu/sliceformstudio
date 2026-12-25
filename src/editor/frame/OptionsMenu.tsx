import { EllipsisVertical } from 'lucide-react';
import { type ComponentProps, useEffect, useRef, useState } from 'react';
import { addPart } from '../loading/loadAhead.ts';
import { editorStore } from '../store/editorStore.ts';
import { PART_MISSING } from '../text/messages.ts';
import { Button } from '../ui/button.tsx';

const loadMenu = async () => (await import('./LoadedMenu.tsx')).LoadedMenu;
type LoadedMenu = Awaited<ReturnType<typeof loadMenu>>;
addPart(loadMenu);

/** The menu at the end of the bar. Its button is there from the start, and everything else is loaded later. */
export function OptionsMenu() {
  const [LoadedMenu, setLoadedMenu] = useState<LoadedMenu | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  // The first click only brings the menu here. It has a button of its own, and that is clicked now.
  useEffect(() => {
    if (LoadedMenu) button.current?.click();
  }, [LoadedMenu]);
  if (LoadedMenu) return <LoadedMenu trigger={<MoreButton ref={button} />} />;
  const load = () =>
    loadMenu().then(
      (loaded) => setLoadedMenu(() => loaded),
      () => editorStore.getState().say(PART_MISSING, 'error'),
    );
  return <MoreButton aria-haspopup="menu" aria-expanded={false} onClick={load} />;
}

const MoreButton = (props: Omit<ComponentProps<typeof Button>, 'look' | 'children'>) => (
  <Button look="icon" aria-label="More options" {...props}>
    <EllipsisVertical className="size-icon" aria-hidden />
  </Button>
);
