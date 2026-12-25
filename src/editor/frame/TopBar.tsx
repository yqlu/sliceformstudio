import { Download, FilePen, FilePlus, FolderOpen, type LucideIcon, Redo2, Undo2 } from 'lucide-react';
import { ActionButton } from '../actions/ActionButton.tsx';
import type { Action } from '../actions/action.ts';
import { newDesign, openFile, save, saveAs } from '../actions/files.ts';
import { redo, undo } from '../actions/history.ts';
import { keysLabel } from '../actions/keys.ts';
import { Button, buttonStyle } from '../ui/button.tsx';
import { Tooltip } from '../ui/tooltip.tsx';
import { DesignName } from './DesignName.tsx';
import { Logo } from './Logo.tsx';
import { OptionsMenu } from './OptionsMenu.tsx';
import { HOME, PAGES } from './pages.ts';

const Divider = () => <span className="mx-1 hidden h-5 w-px bg-line column:block" />;

export const TopBar = () => (
  <header className="flex h-bar shrink-0 items-center border-line border-b bg-table px-1 column:px-2">
    <a href={HOME} className={buttonStyle({ look: 'quiet', className: 'font-semibold' })}>
      <Logo />
      <span className="sr-only wide:not-sr-only">Sliceform Studio</span>
    </a>
    <Divider />
    <BarButton action={newDesign} icon={FilePlus} />
    <BarButton action={openFile} icon={FolderOpen} />
    <BarButton action={save} icon={Download} />
    {/* On a phone it is in the menu. */}
    <span className="hidden column:contents">
      <BarButton action={saveAs} icon={FilePen} />
    </span>
    <Divider />
    <ActionButton action={undo} icon={Undo2} />
    <ActionButton action={redo} icon={Redo2} />
    <DesignName />
    <nav aria-label="Pages" className="hidden wide:flex">
      {PAGES.map(({ name, href }) => (
        <a key={href} href={href} className={buttonStyle({ look: 'quiet' })}>
          {name}
        </a>
      ))}
    </nav>
    <OptionsMenu />
  </header>
);

/** An action important enough to have its name in the bar, if there is room. */
function BarButton({ action: { label, run, ...action }, icon: Icon }: { action: Action; icon: LucideIcon }) {
  const keys = keysLabel(action);
  const button = (
    <Button look="quiet" onClick={run}>
      <Icon className="size-icon" aria-hidden />
      <span className="sr-only column:not-sr-only">{label}</span>
    </Button>
  );
  return keys ? (
    <Tooltip text={label} keys={keys}>
      {button}
    </Tooltip>
  ) : (
    button
  );
}
