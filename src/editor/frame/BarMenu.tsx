import { type ComponentProps, useEffect, useRef, useState } from 'react';
import { addPart } from '../loading/loadAhead.ts';
import { editorStore } from '../store/editorStore.ts';
import { PART_MISSING } from '../text/messages.ts';
import { Button } from '../ui/button.tsx';
import { Tooltip } from '../ui/tooltip.tsx';
import type { BarMenuKind } from './LoadedMenu.tsx';

const loadMenu = async () => (await import('./LoadedMenu.tsx')).LoadedMenu;
type LoadedMenu = Awaited<ReturnType<typeof loadMenu>>;
addPart(loadMenu);

interface BarMenuProps extends Omit<ComponentProps<typeof Button>, 'look' | 'aria-label'> {
  readonly menu: BarMenuKind;
  /** What the button says in its tooltip and to screen readers, because it only has an icon. */
  readonly name: string;
}

/** A button in the top bar with a menu. The button is there from the start, and everything else is loaded later. */
export function BarMenu({ menu, name, ...props }: BarMenuProps) {
  const [LoadedMenu, setLoadedMenu] = useState<LoadedMenu | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  // The first click only brings the menu here. It has a button of its own, and that is clicked now.
  useEffect(() => {
    if (LoadedMenu) button.current?.click();
  }, [LoadedMenu]);
  if (LoadedMenu) {
    const trigger = <Button ref={button} look="icon" aria-label={name} {...props} />;
    return <LoadedMenu menu={menu} name={name} trigger={trigger} />;
  }
  const load = () =>
    loadMenu().then(
      (loaded) => setLoadedMenu(() => loaded),
      () => editorStore.getState().say(PART_MISSING, 'error'),
    );
  return (
    <Tooltip text={name}>
      <Button
        look="icon"
        aria-label={name}
        aria-haspopup="menu"
        aria-expanded={false}
        onClick={load}
        {...props}
      />
    </Tooltip>
  );
}
