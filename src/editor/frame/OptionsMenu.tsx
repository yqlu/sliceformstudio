import { EllipsisVertical, Eraser, FilePen } from 'lucide-react';
import { saveAs } from '../actions/files.ts';
import { keysLabel } from '../actions/keys.ts';
import { clearCanvas } from '../actions/tiles.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { Button } from '../ui/button.tsx';
import { Menu, MenuItem, MenuLink, MenuSection, MenuSwitch } from '../ui/menu.tsx';
import { PAGES } from './pages.ts';

/** What nobody should hit by accident, switches for what few designs need, and on small screens the links to other pages. */
export function OptionsMenu() {
  const { planar, inferredMotifs } = useEditor((state) => state.switches);
  const canClear = useEditor((state) => clearCanvas.isEnabled?.(state) ?? true);
  const { setSwitch } = editorStore.getState();
  return (
    <Menu
      align="end"
      trigger={
        <Button look="icon" aria-label="More options">
          <EllipsisVertical className="size-icon" aria-hidden />
        </Button>
      }
    >
      <div className="column:hidden">
        <MenuSection title="File">
          <MenuItem icon={<FilePen className="size-icon" aria-hidden />} onSelect={saveAs.run}>
            {saveAs.label}
          </MenuItem>
        </MenuSection>
      </div>
      <MenuSection title="Experimental">
        <MenuSwitch isOn={!planar} onChange={(isOn) => setSwitch('planar', !isOn)}>
          Join edges without moving tiles
        </MenuSwitch>
        <MenuSwitch isOn={inferredMotifs} onChange={(isOn) => setSwitch('inferredMotifs', isOn)}>
          Offer inferred motifs
        </MenuSwitch>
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
      <div className="wide:hidden">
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
