import { ChevronDown, EllipsisVertical, Redo2, Undo2 } from 'lucide-react';
import { ActionButton } from '../actions/ActionButton.tsx';
import { save } from '../actions/files.ts';
import { redo, undo } from '../actions/history.ts';
import { keysLabel } from '../actions/keys.ts';
import { Button, buttonStyle } from '../ui/button.tsx';
import { Tooltip } from '../ui/tooltip.tsx';
import { BarMenu } from './BarMenu.tsx';
import { DesignName } from './DesignName.tsx';
import { FILE_BUTTONS, type FileButton } from './fileButtons.ts';
import { Logo } from './Logo.tsx';
import { ModeSwitch } from './ModeSwitch.tsx';
import { HOME, PAGES } from './pages.ts';

const Divider = () => <span className="mx-1 hidden h-5 w-px bg-line modes:block" />;
const Arrow = () => <ChevronDown className="size-3" aria-hidden />;

/** See "The top bar" in docs/editor.md for what is in it at which width. */
export const TopBar = () => (
  <header className="shrink-0 border-line border-b bg-table px-1 column:px-2">
    <Bar />
    {/* There is no room for it in the bar of a phone. */}
    <ModeSwitch className="mb-1 modes:hidden" />
  </header>
);

const Bar = () => (
  <div className="flex h-bar items-center">
    <a href={HOME} className={buttonStyle({ look: 'quiet', className: 'font-semibold max-pages:hidden' })}>
      <Logo />
      Sliceform Studio
    </a>
    <BarMenu menu="pages" look="quiet" aria-label="Pages" className="gap-1 pages:hidden">
      <Logo />
      <Arrow />
    </BarMenu>
    <Divider />
    <BarMenu menu="file" look="quiet" className="gap-1 wide:hidden">
      File
      <Arrow />
    </BarMenu>
    <span className="hidden wide:contents">
      {FILE_BUTTONS.map((button) => (
        <BarButton key={button.action.label} {...button} />
      ))}
      <BarMenu
        menu="saveAs"
        look="icon"
        aria-label="More ways to save"
        className="w-6 rounded-l-none pointer-coarse:w-control"
      >
        <Arrow />
      </BarMenu>
    </span>
    <Divider />
    <ActionButton action={undo} icon={Undo2} />
    <ActionButton action={redo} icon={Redo2} />
    <Divider />
    <ModeSwitch className="max-modes:hidden" />
    <DesignName />
    <nav aria-label="Pages" className="hidden pages:flex">
      {PAGES.map(({ name, href }) => (
        <a key={href} href={href} className={buttonStyle({ look: 'quiet' })}>
          {name}
        </a>
      ))}
    </nav>
    <BarMenu menu="options" look="icon" aria-label="More options">
      <EllipsisVertical className="size-icon" aria-hidden />
    </BarMenu>
  </div>
);

/** An action important enough to have its name in the bar. */
function BarButton({ action, icon: Icon }: FileButton) {
  const keys = keysLabel(action);
  const button = (
    // The menu with other ways to save is right beside Save, as a part of it.
    <Button look="quiet" onClick={action.run} className={action === save ? 'rounded-r-none pr-1.5' : ''}>
      <Icon className="size-icon" aria-hidden />
      {action.label}
    </Button>
  );
  return keys ? (
    <Tooltip text={action.label} keys={keys}>
      {button}
    </Tooltip>
  ) : (
    button
  );
}
