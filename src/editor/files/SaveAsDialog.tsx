import { type FormEvent, useId, useRef, useState } from 'react';
import { editorStore } from '../store/editorStore.ts';
import { Button } from '../ui/button.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { TextField } from '../ui/text-field.tsx';
import { fileNameFrom } from './fileName.ts';
import { downloadAs } from './saveFile.ts';

/** For browsers that can't show the window of the system. */
export function SaveAsDialog() {
  const [name, setName] = useState(editorStore.getState().fileName);
  const [isMissing, setMissing] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const form = useId();
  const close = () => editorStore.getState().showDialog(null);
  const save = (event: FormEvent) => {
    event.preventDefault();
    const allowed = fileNameFrom(name.replace(/\.slfm$/i, ''));
    if (!allowed) {
      setMissing(true);
      field.current?.focus();
      return;
    }
    close();
    void downloadAs(allowed);
  };
  return (
    <Dialog
      title="Save as"
      onClose={close}
      initialFocus={field}
      actions={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button look="main" type="submit" form={form}>
            Save
          </Button>
        </>
      }
    >
      <form id={form} onSubmit={save}>
        <TextField
          ref={field}
          label="Name"
          value={name}
          onChange={(typed) => {
            setName(typed);
            setMissing(false);
          }}
          onFocus={({ currentTarget }) => currentTarget.select()}
          spellCheck={false}
          autoComplete="off"
          error={isMissing ? 'Type a name for the design.' : null}
          help="The file goes where your browser puts downloads."
        />
      </form>
    </Dialog>
  );
}
