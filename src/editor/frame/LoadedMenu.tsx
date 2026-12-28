import { Eraser, FilePen } from 'lucide-react';
import { type ReactElement, type ReactNode, useSyncExternalStore } from 'react';
import { assertNever } from '../../core/brand.ts';
import { isPossible } from '../actions/action.ts';
import { saveAs } from '../actions/files.ts';
import { keysLabel } from '../actions/keys.ts';
import { clearCanvas } from '../actions/tiles.ts';
import {
  APPEARANCES,
  appearanceNow,
  canBeDark,
  chooseAppearance,
  onAppearance,
} from '../drawing/appearance.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { Menu, MenuChoice, MenuItem, MenuLink, MenuSection, MenuSwitch } from '../ui/menu.tsx';
import { PAGES, TYPED_STRIPS } from './pages.ts';

/** What the menus in the top bar are about. */
export type BarMenuKind = 'saveAs' | 'options';

interface LoadedMenuProps {
  readonly menu: BarMenuKind;
  readonly name: string;
  readonly trigger: ReactElement;
}

export const LoadedMenu = ({ menu, name, trigger }: LoadedMenuProps) => (
  <Menu align={menu === 'options' ? 'end' : 'start'} name={name} trigger={trigger}>
    {contentOf(menu)}
  </Menu>
);

function contentOf(menu: BarMenuKind): ReactNode {
  switch (menu) {
    case 'saveAs':
      return <SaveAs />;
    case 'options':
      return <Options />;
    default:
      return assertNever(menu);
  }
}

const SaveAs = () => (
  <MenuItem
    icon={<FilePen className="size-icon" aria-hidden />}
    keys={keysLabel(saveAs)}
    onSelect={saveAs.run}
  >
    {saveAs.label}
  </MenuItem>
);

/**
 * What nobody should hit by accident, switches for what few designs need, how the app looks, and in narrow windows what has no
 * room in the bar.
 */
function Options() {
  const { linking, overlapping } = useEditor((state) => state.switches);
  const canClear = useEditor((state) => isPossible(clearCanvas, state));
  const appearance = useSyncExternalStore(onAppearance, appearanceNow);
  const { setSwitch } = editorStore.getState();
  return (
    <>
      <div className="mb-1 border-line border-b pb-1 wide:hidden">
        <MenuSection title="File">
          <SaveAs />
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
      <div className="mt-1 border-line border-t pt-1 pages:hidden">
        <MenuSection title="Pages">
          {PAGES.map(({ name, href }) => (
            <MenuLink key={href} href={href}>
              {name}
            </MenuLink>
          ))}
        </MenuSection>
      </div>
    </>
  );
}
