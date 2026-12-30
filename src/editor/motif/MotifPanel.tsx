import { CircleAlert } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useStore } from 'zustand/react';
import type { TileDefId } from '../../core/brand.ts';
import { isDrawn } from '../../core/model/tile.ts';
import { generateStrands } from '../../core/pattern/generate.ts';
import { shownDesign } from '../store/editorState.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { tileNameIn } from '../text/names.ts';
import { Button } from '../ui/button.tsx';
import { Panel } from '../ui/panel.tsx';
import { CustomFields, type Section } from './CustomFields.tsx';
import { type MotifDraft, MotifDrafts } from './draft.ts';
import { inferredCopies } from './inferred.ts';
import { MotifChoice } from './MotifChoice.tsx';
import { MotifDrawing } from './MotifDrawing.tsx';
import { inferredMessages, problemMessage } from './messages.ts';
import { ParameterFields } from './ParameterFields.tsx';
import { problemOf } from './problem.ts';
import { changeTemplates, moveControlPoint } from './templates.ts';

const drafts = new MotifDrafts(editorStore);

/** Edits the motif of a tile. All copies on the canvas follow, but only Apply changes the design. */
export function MotifPanel({ def }: { readonly def: TileDefId }) {
  const [draft, setDraft] = useState<MotifDraft | null>(null);
  // Before anything is painted.
  useLayoutEffect(() => {
    const opened = drafts.open(def);
    setDraft(opened);
    return opened?.follow();
  }, [def]);
  return draft && <MotifEditor draft={draft} />;
}

const LARGE = 'column:[--drawing-height:clamp(11rem,33dvh,18rem)]';
/** So that both sliders are in view below it, also on a small laptop, and on a phone below the list of motifs. */
const LEAVES_ROOM = 'max-column:gap-2 column:[--drawing-height:clamp(11rem,calc(100dvh-36.5rem),18rem)]';

/** They stay open for the next tile too. */
let lastOpenSections: readonly Section[] = [];

function MotifEditor({ draft }: { readonly draft: MotifDraft }) {
  const state = useStore(draft.state);
  const { def, motif, selected, tried } = state;
  const name = useEditor(({ design }) => tileNameIn(design, def));
  useEffect(() => watchPointer(draft), [draft]);
  const [openSections, setOpenSections] = useState(lastOpenSections);
  const toggle = (section: Section, isOpen: boolean) => {
    const others = openSections.filter((other) => other !== section);
    lastOpenSections = isOpen ? [...others, section] : others;
    setOpenSections(lastOpenSections);
  };

  const drafted = useMemo(() => ({ ...def, motif }), [def, motif]);
  const problem = useMemo(() => problemOf(drafted), [drafted]);
  const shown = useMemo(() => (tried ? { ...def, motif: tried } : drafted), [def, tried, drafted]);
  const copies = useInferredCopies(def.id, shown.motif.kind === 'infer');
  const isCustom = motif.kind === 'custom';
  const templates = isCustom ? motif.templates : [];

  const close = () => editorStore.getState().showPanel(null);
  return (
    <Panel
      title={name}
      onClose={close}
      problem={
        problem && (
          <p className="flex gap-2">
            <CircleAlert className="mt-px size-icon shrink-0 text-danger" aria-hidden />
            {problemMessage(problem, templates.length)}
          </p>
        )
      }
      actions={
        <>
          <Button
            onClick={() => {
              draft.cancel();
              close();
            }}
          >
            Cancel
          </Button>
          <Button
            look="main"
            disabled={problem?.kind === 'leavesTile'}
            onClick={({ currentTarget }) => {
              const isUnread = goToMistake(currentTarget.closest('section'));
              if (!isUnread && draft.apply()) close();
            }}
          >
            Apply
          </Button>
        </>
      }
    >
      <div className={`flex flex-col gap-4 [--drawing-height:11rem] ${isCustom ? LARGE : LEAVES_ROOM}`}>
        <MotifChoice draft={draft} state={state} />
        {/*
          It stays in view while its settings are scrolled, if that leaves room for them. On a phone, sliders come first, as the
          canvas is close by.
        */}
        <div
          className={`-top-4 z-1 roomy:sticky -mx-4 -my-2 bg-table px-4 py-2 ${isCustom ? '' : 'max-column:order-last'}`}
        >
          <div className="h-(--drawing-height) rounded-control border border-line bg-canvas">
            <MotifDrawing
              def={shown}
              strands={copies?.example ?? (isDrawn(shown) ? generateStrands(shown) : [])}
              selected={tried ? [] : selected}
              isAboutEdges={!tried && isCustom && openSections.includes('edges')}
              onPick={(template, isAdded) => draft.pick(template, isAdded)}
              onMovePoint={(template, point, to) =>
                draft.change(
                  {
                    kind: 'custom',
                    templates: changeTemplates(templates, [template], (it) =>
                      moveControlPoint(def.shape, it, point, to),
                    ),
                  },
                  `point ${template} ${point}`,
                  selected,
                )
              }
              onHold={() => draft.remember()}
            />
          </div>
        </div>
        {/* What gets the keyboard is never scrolled behind the drawing. */}
        <div className="flex flex-col gap-4 empty:hidden roomy:**:scroll-mt-[calc(var(--drawing-height)+1.5rem)]">
          {isCustom ? (
            <CustomFields
              shape={def.shape}
              templates={templates}
              selected={selected}
              openSections={openSections}
              onToggle={toggle}
              onSelect={(next) => draft.select(next)}
              onChange={(...change) => draft.change(...change)}
            />
          ) : motif.kind === 'infer' ? (
            <div className="flex flex-col gap-2">
              <p>Each copy on the canvas continues the strands of the tiles that it is joined to.</p>
              {copies && inferredMessages(copies).map((message) => <p key={message}>{message}</p>)}
            </div>
          ) : motif.kind === 'none' ? null : (
            <ParameterFields
              def={def}
              motif={motif}
              onChange={(next, setting) => draft.change(next, setting)}
            />
          )}
        </div>
      </div>
    </Panel>
  );
}

/** Tells a draft when a pointer goes down and up, wherever that is. Returns a function that stops it. */
function watchPointer(draft: MotifDraft): () => void {
  const listening = new AbortController();
  const options = { signal: listening.signal, capture: true };
  window.addEventListener('pointerdown', () => draft.press(), options);
  window.addEventListener('pointerup', () => draft.release(), options);
  window.addEventListener('pointercancel', () => draft.release(), options);
  return () => listening.abort();
}

/** Otherwise, what was typed there would be lost without a word. False if there is no mistake. */
function goToMistake(panel: Element | null): boolean {
  const field = panel?.querySelector<HTMLElement>('input[aria-invalid=true]');
  if (!field) return false;
  const section = field.closest('details');
  if (section) section.open = true;
  field.focus();
  return true;
}

/** null unless the canvas shows this tile with an inferred motif. */
function useInferredCopies(def: TileDefId, isInferred: boolean) {
  const design = useEditor((state) => (isInferred ? shownDesign(state) : null));
  return useMemo(() => {
    const isShown = design?.palette.some(({ id, motif }) => id === def && motif.kind === 'infer');
    return design && isShown ? inferredCopies(design, def) : null;
  }, [design, def]);
}
