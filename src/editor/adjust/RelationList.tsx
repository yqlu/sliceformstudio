import { useEffect, useRef } from 'react';
import { indexDesign } from '../../core/model/designIndex.ts';
import { clearList } from '../adjusting/list.ts';
import { hasWeights } from '../adjusting/outcome.ts';
import { currentViewport } from '../canvas/Viewport.ts';
import { lastRun } from '../store/adjusting.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { Button } from '../ui/button.tsx';
import { RelationRow } from './RelationRow.tsx';
import { RunButton } from './RunButton.tsx';

/** All relations, and the button that works them out together. */
export function RelationList() {
  const design = useEditor((state) => state.design);
  const adjusting = useEditor((state) => state.adjusting);
  const { relations } = adjusting;
  const list = useRef<HTMLUListElement>(null);
  const count = useRef(relations.length);
  useEffect(() => {
    if (relations.length > count.current)
      list.current?.lastElementChild?.scrollIntoView({ block: 'nearest' });
    count.current = relations.length;
  }, [relations.length]);
  return (
    <section aria-label="Constraints" className="border-line border-t pt-2">
      <h3 className="px-3 pb-1 font-semibold">Constraints</h3>
      <ul ref={list}>
        {relations.map((relation, i) => (
          <RelationRow
            key={relation.id}
            relation={relation}
            number={i + 1}
            design={design}
            index={indexDesign(design)}
            run={lastRun(adjusting, design)}
            hasWeight={hasWeights(design, adjusting)}
          />
        ))}
      </ul>
      <RunButton />
      {relations.length > 1 && (
        <Button
          look="quiet"
          className="mb-2 ml-0.5"
          onClick={() => {
            clearList(editorStore);
            // This button goes with the list.
            currentViewport()?.focus();
          }}
        >
          Clear the list
        </Button>
      )}
    </section>
  );
}
