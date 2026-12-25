import { lazy, Suspense } from 'react';
import { assertNever } from '../../core/brand.ts';
import type { Dialog } from '../store/editorState.ts';
import { useEditor } from '../store/editorStore.ts';

const NewDesignDialog = lazy(async () => ({
  default: (await import('../files/NewDesignDialog.tsx')).NewDesignDialog,
}));
const OpenDesignDialog = lazy(async () => ({
  default: (await import('../files/OpenDesignDialog.tsx')).OpenDesignDialog,
}));
const NewTileDialog = lazy(async () => ({
  default: (await import('../palette/NewTileDialog.tsx')).NewTileDialog,
}));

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
