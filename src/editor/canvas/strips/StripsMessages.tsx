import { shownDesign } from '../../store/editorState.ts';
import { editorStore, useEditor } from '../../store/editorStore.ts';
import { allConflicts } from '../../tracing/conflicts.ts';
import { cropSwitch } from '../../tracing/crops.ts';
import { type StripView, stripsOf, stripViewOf } from '../../tracing/stripView.ts';
import { Button } from '../../ui/button.tsx';

const STRIPS_HELP =
  'G goes to the next strip, and Shift and G to the previous one. Enter paints it in the color that is marked in the list, Backspace takes its color off, and Escape lets go of it.';
const PAPER_HELP =
  'To lift strips out of the model, select a color or a strip in the list. Escape puts them back.';

/** Why there are no strips, and what screen readers say about the drawing and its keys. */
export function StripsMessages() {
  const isPaper = useEditor(({ mode }) => mode.kind === 'paper');
  const design = useEditor(shownDesign);
  const view = isPaper ? stripsOf(design) : stripViewOf(design);
  const isEmpty = view.strips.length === 0;
  return (
    <>
      <div className="sr-only">
        <p id="canvas-summary">{summaryOf(view)}</p>
        <p id="canvas-help">
          {!isEmpty && (isPaper ? PAPER_HELP : STRIPS_HELP)}{' '}
          {isPaper
            ? 'The arrow keys rotate the model, and plus and minus zoom.'
            : 'The arrow keys move the view.'}
        </p>
      </div>
      {isEmpty && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-ink-muted">
          <p className="text-balance">{whyEmpty(view)}</p>
          <Button
            look="main"
            className="pointer-events-auto"
            onClick={() => editorStore.getState().setMode('tiles')}
          >
            Show tiles
          </Button>
        </div>
      )}
    </>
  );
}

function summaryOf(view: StripView): string {
  const count = (number: number, thing: string) => `${number} ${thing}${number === 1 ? '' : 's'}`;
  const left = view.colors.at(-1)?.strips.length ?? 0;
  const conflicts = allConflicts(view).length;
  return [
    count(view.strips.length, 'strip'),
    `${left} not painted`,
    ...(conflicts > 0 ? [`${count(conflicts, 'place')} where two strips can’t be interlaced correctly`] : []),
  ].join(', ');
}

function whyEmpty({ design, hasFailed }: StripView): string {
  if (hasFailed) {
    return 'The motifs on this pattern can’t be traced into strips. Please file a bug report on GitHub.';
  }
  if (cropSwitch(design)?.isOn) return 'There are no visible strips due to the crop. Turn it off in Tiles.';
  return design.groups.length > 0
    ? 'None of these tiles has a motif, so there are no strips. Add motifs with the pencil in the list of tiles.'
    : 'There are no strips yet. Put tiles on the canvas first.';
}
