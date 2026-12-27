import './editor.css';
import { useEffect } from 'react';
import { ACTIONS } from './actions/all.ts';
import { listenToKeyboard } from './actions/keyboard.ts';
import { Canvas } from './canvas/Canvas.tsx';
import { DropTarget } from './files/DropTarget.tsx';
import { keeper } from './files/keepWork.ts';
import { loadWriter } from './files/saveFile.ts';
import { isForStrips, openTemplate, templateIn } from './files/template.ts';
import { CanvasBars } from './frame/CanvasBars.tsx';
import { Dialogs } from './frame/Dialogs.tsx';
import { EmptyCanvas } from './frame/EmptyCanvas.tsx';
import { loadToasts, Notices } from './frame/Notices.tsx';
import { Opening } from './frame/Opening.tsx';
import { SideColumn } from './frame/SideColumn.tsx';
import { SidePanel } from './frame/SidePanel.tsx';
import { TopBar } from './frame/TopBar.tsx';
import { loadAhead } from './loading/loadAhead.ts';
import { editorStore } from './store/editorStore.ts';
import { Announcements } from './ui/announcements.tsx';
import { TooltipProvider } from './ui/tooltip.tsx';

// Before anything is on the screen, so that nobody is asked to start a design that is already on its way.
const template = templateIn(location.search);
if (template !== null) void openTemplate(template, isForStrips(location.search) ? 'strips' : 'tiles');

export default function Editor() {
  useEffect(() => listenToKeyboard(ACTIONS, editorStore), []);
  useEffect(() => keeper.start(), []);
  // Without these, someone could lose work and not even be told.
  useEffect(() => loadAhead([loadToasts, loadWriter]), []);
  return (
    <TooltipProvider>
      <div className="flex h-dvh flex-col">
        <TopBar />
        <main className="relative flex min-h-0 flex-1 flex-col-reverse column:flex-row">
          <SideColumn />
          <div className="@container-size relative min-h-0 min-w-0 flex-1">
            <Canvas />
            <EmptyCanvas />
            <Opening />
            <CanvasBars />
          </div>
          <SidePanel />
        </main>
      </div>
      <Dialogs />
      <DropTarget />
      <Notices />
      <Announcements />
    </TooltipProvider>
  );
}
