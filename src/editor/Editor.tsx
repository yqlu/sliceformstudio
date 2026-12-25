import './theme.css';
import { useEffect } from 'react';
import { ACTIONS } from './actions/all.ts';
import { listenToKeyboard } from './actions/keyboard.ts';
import { Canvas } from './canvas/Canvas.tsx';
import { openTemplate, templateIn } from './files/template.ts';
import { Dialogs } from './frame/Dialogs.tsx';
import { EmptyCanvas } from './frame/EmptyCanvas.tsx';
import { Notices } from './frame/Notices.tsx';
import { SelectionBar } from './frame/SelectionBar.tsx';
import { SidePanel } from './frame/SidePanel.tsx';
import { TopBar } from './frame/TopBar.tsx';
import { ZoomBar } from './frame/ZoomBar.tsx';
import { Palette } from './palette/Palette.tsx';
import { editorStore } from './store/editorStore.ts';
import { TooltipProvider } from './ui/tooltip.tsx';

// Before anything is on the screen, so that nobody is asked to start a design that is already on its way.
const template = templateIn(location.search);
if (template !== null) void openTemplate(template);

export default function Editor() {
  useEffect(() => listenToKeyboard(ACTIONS, editorStore), []);
  return (
    <TooltipProvider>
      <div className="flex h-dvh flex-col">
        <TopBar />
        <main className="relative flex min-h-0 flex-1 flex-col-reverse column:flex-row">
          <Palette />
          <div className="relative min-h-0 min-w-0 flex-1">
            <Canvas />
            <EmptyCanvas />
            {/* The first one is at the bottom if they don't fit beside each other. */}
            <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-wrap-reverse items-center gap-2">
              <ZoomBar />
              <SelectionBar />
            </div>
          </div>
          <SidePanel />
        </main>
      </div>
      <Dialogs />
      <Notices />
    </TooltipProvider>
  );
}
