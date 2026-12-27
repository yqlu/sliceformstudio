import { Eraser, FilePen } from 'lucide-react';
import { type ReactElement, useSyncExternalStore } from 'react';
import { isPossible } from '../actions/action.ts';
import { saveAs } from '../actions/files.ts';
import { keysLabel } from '../actions/keys.ts';
import { clearCanvas } from '../actions/tiles.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { Menu, MenuChoice, MenuItem, MenuLink, MenuSection, MenuSwitch } from '../ui/menu.tsx';
import { APPEARANCES, appearanceNow, canBeDark, chooseAppearance, onAppearance } from './appearance.ts';
import { PAGES, TYPED_STRIPS } from './pages.ts';

/**
 * What nobody should hit by accident, switches for what few designs need, how the app looks, and on small screens what has no
 * room in the bar.
 */
export function LoadedMenu({ trigger }: { readonly trigger: ReactElement }) {
  const { linking, overlapping } = useEditor((state) => state.switches);
  const canClear = useEditor((state) => isPossible(clearCanvas, state));
  const appearance = useSyncExternalStore(onAppearance, appearanceNow);
  const { setSwitch } = editorStore.getState();
  return (
    <Menu align="end" trigger={trigger}>
      <div className="mb-1 border-line border-b pb-1 column:hidden">
        <MenuSection title="File">
          <MenuItem icon={<FilePen className="size-icon" aria-hidden />} onSelect={saveAs.run}>
            {saveAs.label}
          </MenuItem>
        </MenuSection>
      </div>
      <div>
        <MenuSection title="Experimental">
          <MenuSwitch
            isOn={linking}
            onChange={(isOn) => setSwitch('linking', isOn)}
            help="For designs that don’t lie flat, like cylinders and polyhedra"
          >
            Join edges without moving tiles
          </MenuSwitch>
          <MenuSwitch
            isOn={overlapping}
            onChange={(isOn) => setSwitch('overlapping', isOn)}
            help="For designs that wind around more than once, like helices"
          >
            Let tiles overlap
          </MenuSwitch>
          <MenuLink href={TYPED_STRIPS.href}>{TYPED_STRIPS.name}</MenuLink>
        </MenuSection>
        <MenuSection title="Canvas">
          <MenuItem
            icon={<Eraser className="size-icon" aria-hidden />}
            keys={keysLabel(clearCanvas)}
            disabled={!canClear}
            onSelect={clearCanvas.run}
          >
            {clearCanvas.label}
          </MenuItem>
        </MenuSection>
        {canBeDark() && (
          <MenuSection title="Appearance">
            <MenuChoice value={appearance} onChange={chooseAppearance} options={APPEARANCES} />
          </MenuSection>
        )}
      </div>
      <div className="mt-1 border-line border-t pt-1 wide:hidden">
        <MenuSection title="Pages">
          {PAGES.map(({ name, href }) => (
            <MenuLink key={href} href={href}>
              {name}
            </MenuLink>
          ))}
        </MenuSection>
      </div>
    </Menu>
  );
}
