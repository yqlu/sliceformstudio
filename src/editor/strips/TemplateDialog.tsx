import { useMemo } from 'react';
import type { HexColor } from '../../core/brand.ts';
import { roundTo } from '../../core/geometry/numeric.ts';
import type { StripSettings } from '../../core/model/design.ts';
import { finishedSize } from '../../core/trace/finishedSize.ts';
import { mmOnPaper } from '../../core/trace/paper.ts';
import { shownDesign } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { savedMessage } from '../text/messages.ts';
import { type StripView, stripViewOf } from '../tracing/stripView.ts';
import { colorName } from '../tracing/swatches.ts';
import { ADVICE_FOR_DESIGN } from './template/problems.ts';
import { shownMm } from './template/sizes.ts';
import { mm, NumberEntry } from './template/TemplateReport.tsx';
import { TemplateSheet } from './template/TemplateSheet.tsx';
import { templateName } from './template/templateName.ts';
import { pieceName } from './texts.ts';

const settingsNow = () => shownDesign(editorStore.getState()).settings;

/** They are part of the design, so that a template can be made again. A drag of a slider is one undo step. */
const change = (settings: Partial<StripSettings>) =>
  editorStore.getState().run({ kind: 'setSettings', settings }, undefined, Object.keys(settings).join());

/** The sheet with all strips of one color, or of those without one. */
export function TemplateDialog({ color }: { readonly color: HexColor | null }) {
  const view = stripViewOf(useEditor(shownDesign));
  const strips = stripsOf(view, color);
  return (
    <TemplateSheet
      title={`Cutting template: ${color ? colorName(color) : 'strips that aren’t painted'}`}
      note={noteOnLoops(strips.filter(({ closed }) => closed).length)}
      strips={strips.map(({ lengths }) => lengths)}
      settings={view.design.settings}
      onChange={change}
      settingsNow={settingsNow}
      advice={ADVICE_FOR_DESIGN}
      numbers={<FinishedPiece view={view} />}
      fileName={templateName(editorStore.getState().fileName, color)}
      onSaved={(fileName) => editorStore.getState().say(savedMessage('downloaded', fileName))}
      onClose={() => editorStore.getState().showDialog(null)}
    />
  );
}

/** The size of what all strips of the design make together. */
function FinishedPiece({ view: { design, traced } }: { readonly view: StripView }) {
  const { settings } = design;
  // biome-ignore lint/correctness/useExhaustiveDependencies: with other strips, there are other traced ones too
  const finished = useMemo(() => finishedSize(design, traced), [traced]);
  const onPaper = (length: number) => roundTo(mmOnPaper(length, settings), 1);
  return (
    <NumberEntry name={pieceName(finished ?? { isOneOfSeveral: false, isLinked: false })}>
      {finished
        ? `${onPaper(finished.length)}\u00a0×\u00a0${mm(onPaper(finished.width))}, ${mm(shownMm(settings.stripHeight))}\u00a0high`
        : '–'}
    </NumberEntry>
  );
}

const stripsOf = ({ colors }: StripView, color: HexColor | null) =>
  colors.find((one) => one.color === color)?.strips.map(({ strip }) => strip) ?? [];

function noteOnLoops(loops: number): string | undefined {
  if (loops === 0) return undefined;
  return loops === 1
    ? 'One strip is a loop. It repeats its first part as a tab to glue.'
    : `${loops} strips are loops. They repeat their first part as a tab to glue.`;
}
