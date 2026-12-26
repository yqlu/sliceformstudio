import { indexDesign } from '../../core/model/designIndex.ts';
import { startRun, stopRun, useWork } from '../adjusting/run.ts';
import { lastRun } from '../store/adjusting.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { Button } from '../ui/button.tsx';
import { HELP } from '../ui/field.ts';
import { RelationRow } from './RelationRow.tsx';

/** All relations, and the button that works them out together. */
export function RelationList() {
  const design = useEditor((state) => state.design);
  const adjusting = useEditor((state) => state.adjusting);
  const { relations } = adjusting;
  const run = lastRun(adjusting, design);
  return (
    <section aria-label="Relations" className="border-line border-t pt-2">
      <h3 className="px-3 pb-1 font-semibold">Relations</h3>
      <ul>
        {relations.map((relation, i) => (
          <RelationRow
            key={relation.id}
            relation={relation}
            number={i + 1}
            design={design}
            index={indexDesign(design)}
            run={run}
          />
        ))}
      </ul>
      <RunButton />
    </section>
  );
}

function RunButton() {
  const running = useWork((state) => state.running);
  return (
    <div className="flex flex-col gap-2 p-3">
      {running ? (
        <Button onClick={stopRun}>Stop</Button>
      ) : (
        <Button look="main" onClick={() => startRun(editorStore)}>
          Adjust
        </Button>
      )}
      <p aria-live="polite" className={HELP}>
        {running
          ? `Working it out, ${running.tries} tries so far.`
          : 'All relations are worked out together. Until then, nothing changes.'}
      </p>
    </div>
  );
}
