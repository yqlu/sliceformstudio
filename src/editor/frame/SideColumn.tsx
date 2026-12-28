import type { ComponentType } from 'react';
import { whenNeeded } from '../loading/whenNeeded.tsx';
import { Palette } from '../palette/Palette.tsx';
import { editorStore, useEditor } from '../store/editorStore.ts';
import type { ModeKind } from '../store/mode.ts';

/** As large as what is on its way, so that the canvas has its width from the start. */
const Empty = () => (
  <div className="h-2/5 shrink-0 border-line border-t bg-table column:h-auto column:w-palette column:border-t-0 column:border-r" />
);

const columnWhenNeeded = (load: () => Promise<ComponentType>): ComponentType =>
  whenNeeded(load, () => editorStore.getState().setMode('tiles'), <Empty />);

const Strips = columnWhenNeeded(async () => (await import('../strips/StripsColumn.tsx')).StripsColumn);

/** What there is to work with in each mode: tiles, colors for strips, or what a tool needs. */
const COLUMNS: Readonly<Record<ModeKind, ComponentType>> = {
  tiles: Palette,
  strips: Strips,
  paper: Strips,
  adjust: columnWhenNeeded(async () => (await import('../adjust/AdjustColumn.tsx')).AdjustColumn),
  crop: columnWhenNeeded(async () => (await import('../crop/CropColumn.tsx')).CropColumn),
};

export function SideColumn() {
  const Column = COLUMNS[useEditor(({ mode }) => mode.kind)];
  return <Column />;
}
