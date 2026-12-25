import { missingJoins } from '../../core/commands/joinTouching.ts';
import type { EditorStore } from '../store/createEditorStore.ts';
import { missingJoinsMessage } from '../text/messages.ts';

/** Offers once, for each design that is opened, to join the edges that lie on each other. Returns a function that stops. */
export function offerJoins(store: EditorStore): () => void {
  let offered = 0;
  const offer = () => {
    const { opened, design, say } = store.getState();
    if (opened === offered) return;
    offered = opened;
    const { length } = missingJoins(design);
    if (length === 0) return;
    const join = () => void store.getState().run({ kind: 'joinTouching' });
    say(missingJoinsMessage(length), 'info', { label: 'Join them', run: join });
  };
  // A design can be there before the canvas is.
  offer();
  return store.subscribe(offer);
}
