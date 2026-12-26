import type { ComponentType } from 'react';
import { whenNeeded } from '../loading/whenNeeded.tsx';
import { Palette } from '../palette/Palette.tsx';
import { editorStore, useEditor } from '../store/editorStore.ts';
import type { ModeKind } from '../store/mode.ts';

const notWithoutCode = () => editorStore.getState().setMode('tiles');

/** What there is to work with in each mode: tiles, colors for strips, or what a tool needs. */
const COLUMNS: Readonly<Record<ModeKind, ComponentType>> = {
  tiles: Palette,
  strips: whenNeeded(async () => (await import('../strips/StripsColumn.tsx')).StripsColumn, notWithoutCode),
  adjust: whenNeeded(async () => (await import('../adjust/AdjustColumn.tsx')).AdjustColumn, notWithoutCode),
  crop: whenNeeded(async () => (await import('../crop/CropColumn.tsx')).CropColumn, notWithoutCode),
};

export function SideColumn() {
  const Column = COLUMNS[useEditor(({ mode }) => mode.kind)];
  return <Column />;
}
