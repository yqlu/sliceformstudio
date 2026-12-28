import { shownDesign } from '../../store/editorState.ts';
import { editorStore, useEditor } from '../../store/editorStore.ts';
import { allConflicts } from '../../tracing/conflicts.ts';
import { cropSwitch } from '../../tracing/crops.ts';
import { type StripView, stripViewOf } from '../../tracing/stripView.ts';
import { Button } from '../../ui/button.tsx';

/** Why there are no strips, and what screen readers say about the drawing and its keys. */
export function StripsMessages() {
  const view = stripViewOf(useEditor(shownDesign));
  const isEmpty = view.strips.length === 0;
  return (
    <>
      <div className="sr-only">
        <p id="canvas-summary">{summaryOf(view)}</p>
        <p id="canvas-help">
          {!isEmpty &&
            'G goes to the next strip, and Shift and G to the previous one. Enter paints it in the color that is marked in the list, Backspace takes its color off, and Escape lets go of it. '}
          The arrow keys move the view.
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
