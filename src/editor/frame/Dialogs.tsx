import { assertNever } from '../../core/brand.ts';
import { whenNeeded } from '../loading/whenNeeded.tsx';
import type { Dialog } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';

const close = () => editorStore.getState().showDialog(null);

const NewDesignDialog = whenNeeded(
  async () => (await import('../files/NewDesignDialog.tsx')).NewDesignDialog,
  close,
);
const OpenDesignDialog = whenNeeded(
  async () => (await import('../files/OpenDesignDialog.tsx')).OpenDesignDialog,
  close,
);
const SaveAsDialog = whenNeeded(async () => (await import('../files/SaveAsDialog.tsx')).SaveAsDialog, close);
const NewTileDialog = whenNeeded(
  async () => (await import('../palette/NewTileDialog.tsx')).NewTileDialog,
  close,
);

const PictureDialog = whenNeeded(
  async () => (await import('../strips/PictureDialog.tsx')).PictureDialog,
  close,
);
const TemplateDialog = whenNeeded(
  async () => (await import('../strips/TemplateDialog.tsx')).TemplateDialog,
  close,
);

/** The open dialog. Each one is loaded when it is needed. */
export function Dialogs() {
  const dialog = useEditor((state) => state.dialog);
  return dialog && contentOf(dialog);
}

function contentOf(dialog: Dialog) {
  switch (dialog.kind) {
    case 'newDesign':
      return <NewDesignDialog />;
    case 'openDesign':
      return <OpenDesignDialog />;
    case 'saveAs':
      return <SaveAsDialog />;
    case 'newTile':
      return <NewTileDialog />;
    case 'picture':
      return <PictureDialog />;
    case 'template':
      return <TemplateDialog color={dialog.color} />;
    default:
      return assertNever(dialog);
  }
}
