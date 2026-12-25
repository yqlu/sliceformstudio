import { editorStore } from '../store/editorStore.ts';
import { Button } from '../ui/button.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { Starters } from './Starters.tsx';
import { startEmpty } from './startEmpty.ts';

export function NewDesignDialog() {
  const close = () => editorStore.getState().showDialog(null);
  return (
    <Dialog
      title="New design"
      description="Pick a tiling to start with. You can change everything about it later."
      size="wide"
      onClose={close}
      actions={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button onClick={startEmpty}>Start with an empty canvas</Button>
        </>
      }
    >
      <Starters />
    </Dialog>
  );
}
