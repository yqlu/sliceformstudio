import {
  ChevronDown,
  EllipsisVertical,
  FilePlus,
  FolderOpen,
  type LucideIcon,
  Redo2,
  Save,
  Undo2,
} from 'lucide-react';
import { ActionButton } from '../actions/ActionButton.tsx';
import type { Action } from '../actions/action.ts';
import { newDesign, openFile, save } from '../actions/files.ts';
import { redo, undo } from '../actions/history.ts';
import { keysLabel } from '../actions/keys.ts';
import { Button, buttonStyle } from '../ui/button.tsx';
import { Tooltip } from '../ui/tooltip.tsx';
import { BarMenu } from './BarMenu.tsx';
import { DesignName } from './DesignName.tsx';
import { Logo } from './Logo.tsx';
import { ModeSwitch } from './ModeSwitch.tsx';
import { HOME, PAGES } from './pages.ts';

const Divider = () => <span className="mx-1 hidden h-5 w-px bg-line column:block" />;

/** See "The top bar" in docs/editor.md for what is in it at which width. */
export const TopBar = () => (
  <header className="shrink-0 border-line border-b bg-table px-1 column:px-2">
    <Bar />
    {/* There is no room for it in the bar of a phone. */}
    <ModeSwitch className="mb-1 column:hidden" />
  </header>
);

const Bar = () => (
  <div className="flex h-bar items-center">
    <a href={HOME} className={buttonStyle({ look: 'quiet', className: 'font-semibold' })}>
      <Logo />
      <span className="sr-only pages:not-sr-only">Sliceform Studio</span>
    </a>
    <Divider />
    <BarButton action={newDesign} icon={FilePlus} />
    <BarButton action={openFile} icon={FolderOpen} />
    <BarButton action={save} icon={Save} className="wide:rounded-r-none wide:pr-1.5" />
    {/* A part of Save. In narrower windows, what it has is in the menu at the end. */}
    <BarMenu
      menu="saveAs"
      look="icon"
      aria-label="More ways to save"
      className="max-w-6 rounded-l-none max-wide:hidden pointer-coarse:max-w-control"
    >
      <ChevronDown className="size-3" aria-hidden />
    </BarMenu>
    <Divider />
    <ActionButton action={undo} icon={Undo2} className="max-w-bar-icon" />
    <ActionButton action={redo} icon={Redo2} className="max-w-bar-icon" />
    <Divider />
    <ModeSwitch className="max-column:hidden" />
    <DesignName />
    <nav aria-label="Pages" className="hidden pages:flex">
      {PAGES.map(({ name, href }) => (
        <a key={href} href={href} className={buttonStyle({ look: 'quiet' })}>
          {name}
        </a>
      ))}
    </nav>
    <BarMenu menu="options" look="icon" aria-label="More options" className="max-w-bar-icon">
      <EllipsisVertical className="size-icon" aria-hidden />
    </BarMenu>
  </div>
);

interface BarButtonProps {
  readonly action: Action;
  readonly icon: LucideIcon;
  readonly className?: string;
}

/** An action important enough to have its name in the bar, if there is room. */
const BarButton = ({ action, icon: Icon, className = '' }: BarButtonProps) => (
  <Tooltip text={action.label} keys={keysLabel(action)}>
    <Button look="quiet" onClick={action.run} className={`max-wide:w-bar-icon max-wide:px-0 ${className}`}>
      <Icon className="size-icon" aria-hidden />
      <span className="sr-only wide:not-sr-only">{action.label}</span>
    </Button>
  </Tooltip>
);
