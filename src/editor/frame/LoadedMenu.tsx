import { Eraser } from 'lucide-react';
import { type ReactElement, type ReactNode, useSyncExternalStore } from 'react';
import { assertNever } from '../../core/brand.ts';
import { isPossible } from '../actions/action.ts';
import { keysLabel } from '../actions/keys.ts';
import { clearCanvas } from '../actions/tiles.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { Menu, MenuChoice, MenuItem, MenuLink, MenuSection, MenuSwitch } from '../ui/menu.tsx';
import { APPEARANCES, appearanceNow, canBeDark, chooseAppearance, onAppearance } from './appearance.ts';
import { FILE_BUTTONS, type FileButton, SAVE_AS } from './fileButtons.ts';
import { HOME, PAGES, TYPED_STRIPS } from './pages.ts';

/** What the menus in the top bar are about. */
export type BarMenuKind = 'pages' | 'file' | 'saveAs' | 'options';

interface LoadedMenuProps {
  readonly menu: BarMenuKind;
  readonly trigger: ReactElement;
}

export const LoadedMenu = ({ menu, trigger }: LoadedMenuProps) => (
  <Menu align={menu === 'options' ? 'end' : 'start'} trigger={trigger}>
    {contentOf(menu)}
  </Menu>
);

function contentOf(menu: BarMenuKind): ReactNode {
  switch (menu) {
    case 'pages':
      return [{ name: 'Home', href: HOME }, ...PAGES].map(({ name, href }) => (
        <MenuLink key={href} href={href}>
          {name}
        </MenuLink>
      ));
    case 'file':
      return [...FILE_BUTTONS, SAVE_AS].map((button) => <FileItem key={button.action.label} {...button} />);
    case 'saveAs':
      return <FileItem {...SAVE_AS} />;
    case 'options':
      return <Options />;
    default:
      return assertNever(menu);
  }
}

const FileItem = ({ action, icon: Icon }: FileButton) => (
  <MenuItem icon={<Icon className="size-icon" aria-hidden />} keys={keysLabel(action)} onSelect={action.run}>
    {action.label}
  </MenuItem>
);

/** What nobody should hit by accident, switches for what few designs need, and how the app looks. */
function Options() {
  const { linking, overlapping } = useEditor((state) => state.switches);
  const canClear = useEditor((state) => isPossible(clearCanvas, state));
  const appearance = useSyncExternalStore(onAppearance, appearanceNow);
  const { setSwitch } = editorStore.getState();
  return (
    <>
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
    </>
  );
}
