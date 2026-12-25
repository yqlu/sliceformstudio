import { lazy, Suspense } from 'react';
import { assertNever } from '../../core/brand.ts';
import type { Dialog } from '../store/editorState.ts';
import { useEditor } from '../store/editorStore.ts';
import { loadPart } from './loadPart.ts';

const NewDesignDialog = lazy(() =>
  loadPart(import('../files/NewDesignDialog.tsx').then((part) => part.NewDesignDialog)),
);
const OpenDesignDialog = lazy(() =>
  loadPart(import('../files/OpenDesignDialog.tsx').then((part) => part.OpenDesignDialog)),
);
const NewTileDialog = lazy(() =>
  loadPart(import('../palette/NewTileDialog.tsx').then((part) => part.NewTileDialog)),
);

/** The open dialog. Each one is loaded when it is needed. */
export function Dialogs() {
  const dialog = useEditor((state) => state.dialog);
  return dialog && <Suspense>{contentOf(dialog)}</Suspense>;
}

function contentOf(dialog: Dialog) {
  switch (dialog.kind) {
    case 'newDesign':
      return <NewDesignDialog />;
    case 'openDesign':
      return <OpenDesignDialog />;
    case 'newTile':
      return <NewTileDialog />;
    default:
      return assertNever(dialog);
  }
}
