import { FilePen, FilePlus, FolderOpen, type LucideIcon, Save } from 'lucide-react';
import type { Action } from '../actions/action.ts';
import { newDesign, openFile, save, saveAs } from '../actions/files.ts';

export interface FileButton {
  readonly action: Action;
  readonly icon: LucideIcon;
}

/** In the top bar, or in its menu "File" if there is no room for them. */
export const FILE_BUTTONS: readonly FileButton[] = [
  { action: newDesign, icon: FilePlus },
  { action: openFile, icon: FolderOpen },
  { action: save, icon: Save },
];

/** Always in a menu, because few people need it. */
export const SAVE_AS: FileButton = { action: saveAs, icon: FilePen };
