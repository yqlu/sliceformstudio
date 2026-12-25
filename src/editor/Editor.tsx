import './theme.css';
import { useEffect, useLayoutEffect } from 'react';
import { ACTIONS } from './actions/all.ts';
import { listenToKeyboard } from './actions/keyboard.ts';
import { Canvas } from './canvas/Canvas.tsx';
import { openTemplate, templateIn } from './files/template.ts';
import { Dialogs } from './frame/Dialogs.tsx';
import { EmptyCanvas } from './frame/EmptyCanvas.tsx';
import { SidePanel } from './frame/SidePanel.tsx';
import { TopBar } from './frame/TopBar.tsx';
import { ZoomBar } from './frame/ZoomBar.tsx';
import { Palette } from './palette/Palette.tsx';
import { editorStore, useEditor } from './store/editorStore.ts';
import { Toasts } from './ui/toast.tsx';
import { TooltipProvider } from './ui/tooltip.tsx';

export default function Editor() {
  useEffect(() => listenToKeyboard(ACTIONS, editorStore), []);
  // Before the first paint, so that nobody is asked to start a design that is already on its way.
  useLayoutEffect(() => {
    const template = templateIn(location.search);
    if (template !== null) void openTemplate(template);
  }, []);
  return (
    <TooltipProvider>
      <div className="flex h-dvh flex-col">
        <TopBar />
        <main className="relative flex min-h-0 flex-1 flex-col-reverse column:flex-row">
          <Palette />
          <div className="relative min-h-0 min-w-0 flex-1">
            <Canvas />
            <EmptyCanvas />
            <ZoomBar />
          </div>
          <SidePanel />
        </main>
      </div>
      <Dialogs />
      <Toasts notice={useEditor((state) => state.notice)} />
    </TooltipProvider>
  );
}
