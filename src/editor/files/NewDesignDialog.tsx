import { EMPTY_DESIGN } from '../../core/model/design.ts';
import { UNTITLED } from '../store/createEditorStore.ts';
import { hasUnsavedChanges } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { Button } from '../ui/button.tsx';
import { Dialog } from '../ui/dialog.tsx';

export function NewDesignDialog() {
  const isUnsaved = useEditor(hasUnsavedChanges);
  const close = () => editorStore.getState().showDialog(null);
  return (
    <Dialog
      title="New design"
      onClose={close}
      actions={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button look="main" onClick={() => editorStore.getState().open(EMPTY_DESIGN, UNTITLED)}>
            Start empty
          </Button>
        </>
      }
    >
      <p>
        {isUnsaved
          ? 'You start with an empty canvas. The changes since you last saved this design are lost.'
          : 'You start with an empty canvas.'}
      </p>
    </Dialog>
  );
}
