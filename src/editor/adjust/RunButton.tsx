import { useEffect, useRef } from 'react';
import { inWorker } from '../adjusting/inWorker.ts';
import { isBroken, type Outcome, outcomeOf } from '../adjusting/outcome.ts';
import { isRunning, startRun, stopRun, useWork } from '../adjusting/run.ts';
import { showTiles, tilesOf } from '../canvas/adjust/brokenTiles.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import {
  brokenText,
  NOTHING_LEFT,
  OLD_LINES,
  OUTCOMES,
  runningText,
  STOPPED,
  waitingText,
} from '../text/relations.ts';
import { Button } from '../ui/button.tsx';
import { HELP } from '../ui/field.ts';

/** Starts to work, or stops that, and says what came out. */
export function RunButton() {
  const design = useEditor((state) => state.design);
  const adjusting = useEditor((state) => state.adjusting);
  const running = useWork((state) => state.running);
  const wasStopped = useWork(({ stoppedFor }) => stoppedFor === adjusting.relations);
  const outcome = outcomeOf(design, adjusting);
  const text = useRef<HTMLDivElement>(null);
  const isLong = running?.isLong ?? false;
  // On a small screen, there may only have been room for the button.
  useEffect(() => {
    if (outcome.kind !== 'waiting' || isLong) text.current?.scrollIntoView({ block: 'nearest' });
  }, [outcome.kind, isLong]);
  const press = () => {
    if (isLong) stopRun();
    else if (!isRunning()) startRun(editorStore, inWorker);
  };
  return (
    <div className="flex flex-col gap-2 p-3">
      <Button
        look={isLong ? 'plain' : 'main'}
        disabled={outcome.kind === 'nothingLeft'}
        focusableWhenDisabled
        onClick={press}
      >
        {isLong ? 'Stop' : 'Adjust'}
      </Button>
      <div ref={text} aria-live="polite" className={`flex flex-col gap-1 ${HELP}`}>
        {running?.isLong ? (
          <p>{runningText(running.tries)}</p>
        ) : wasStopped ? (
          <p>{STOPPED}</p>
        ) : (
          <OutcomeText outcome={outcome} />
        )}
      </div>
    </div>
  );
}

function OutcomeText({ outcome }: { readonly outcome: Outcome }) {
  const design = useEditor((state) => state.design);
  const count = useEditor((state) => state.adjusting.relations.length);
  if (outcome.kind === 'waiting') return <p>{waitingText(count)}</p>;
  if (outcome.kind === 'nothingLeft') return <p>{NOTHING_LEFT}</p>;
  const { run } = outcome;
  const { broken } = run.result;
  return (
    <>
      <p className="text-body text-ink">{OUTCOMES[outcome.kind]}</p>
      {isBroken(broken) && (
        <div className="text-body text-danger">
          <p>{brokenText(design, broken)}</p>
          <Button className="mt-1 text-ink" onClick={() => showTiles(tilesOf(design, broken))}>
            Show where
          </Button>
        </div>
      )}
      {run.made !== run.before && <p>{OLD_LINES}</p>}
    </>
  );
}
