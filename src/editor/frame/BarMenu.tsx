import { type ComponentProps, useEffect, useRef, useState } from 'react';
import { addPart } from '../loading/loadAhead.ts';
import { editorStore } from '../store/editorStore.ts';
import { PART_MISSING } from '../text/messages.ts';
import { Button } from '../ui/button.tsx';
import type { BarMenuKind } from './LoadedMenu.tsx';

const loadMenu = async () => (await import('./LoadedMenu.tsx')).LoadedMenu;
type LoadedMenu = Awaited<ReturnType<typeof loadMenu>>;
addPart(loadMenu);

interface BarMenuProps extends ComponentProps<typeof Button> {
  readonly menu: BarMenuKind;
}

/** A button in the top bar with a menu. The button is there from the start, and everything else is loaded later. */
export function BarMenu({ menu, ...props }: BarMenuProps) {
  const [LoadedMenu, setLoadedMenu] = useState<LoadedMenu | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  // The first click only brings the menu here. It has a button of its own, and that is clicked now.
  useEffect(() => {
    if (LoadedMenu) button.current?.click();
  }, [LoadedMenu]);
  if (LoadedMenu) return <LoadedMenu menu={menu} trigger={<Button ref={button} {...props} />} />;
  const load = () =>
    loadMenu().then(
      (loaded) => setLoadedMenu(() => loaded),
      () => editorStore.getState().say(PART_MISSING, 'error'),
    );
  return <Button aria-haspopup="menu" aria-expanded={false} onClick={load} {...props} />;
}
