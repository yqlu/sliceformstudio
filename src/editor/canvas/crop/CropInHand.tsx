import { useLayoutEffect } from 'react';
import { hasArea, type Picked } from '../../../core/crop/pick.ts';
import type { Point } from '../../../core/geometry/space.ts';
import type { Group } from '../../../core/model/design.ts';
import type { DesignIndex } from '../../../core/model/designIndex.ts';
import { polygonPath, segmentsPath } from '../../drawing/paths.ts';
import { editorStore, useEditor } from '../../store/editorStore.ts';
import { outlineIds } from '../groupLayers.ts';
import { useHighlight } from '../highlights.ts';
import { aimAt, canBeCropped } from './aim.ts';
import { draftOf, usePicked } from './picked.ts';

interface CropInHandProps {
  readonly group: Group;
  readonly index: DesignIndex;
}

/** The crop of the group that the tool is about, with what a click makes of it. Whatever is cut off is pale. */
export function CropInHand({ group, index }: CropInHandProps) {
  const picked = usePicked(group);
  useDraft(group, picked);
  const pointed = useHighlight((now) => (now?.kind === 'crop' && now.group === group.id ? now.aim : null));
  const place = useEditor(({ mode }) => (mode.kind === 'crop' ? mode.at : null));
  const atPlace = place && canBeCropped(index, group.id) ? aimAt(picked, place) : null;
  const aim = pointed ?? atPlace;
  const shown = aim?.does === 'move' ? aim.next : picked;
  return (
    <>
      {hasArea(shown) && group.crop?.isOn && <Pale group={group} index={index} except={shown} />}
      {aim?.does === 'add' && (
        <path
          d={outlinePath(aim.next)}
          data-crop-next
          className="stroke-[calc(var(--screen-px)*2)] stroke-ink-muted [stroke-dasharray:calc(var(--screen-px)*6)_calc(var(--screen-px)*5)]"
        />
      )}
      <path
        d={outlinePath(shown)}
        data-crop-outline
        className="stroke-[calc(var(--screen-px)*2.5)] stroke-accent"
      />
      {shown.map((corner) => (
        <Dot key={`${corner.x} ${corner.y}`} at={corner} look="corner" />
      ))}
      {aim?.at && <Dot at={aim.at} look={lookOf(aim.does, pointed !== null)} />}
    </>
  );
}

const lookOf = (does: 'add' | 'remove' | 'move', isPointer: boolean): keyof typeof DOTS => {
  if (does === 'add') return 'next';
  // Enter doesn't take a corner away, so for the keyboard it isn't red.
  return does === 'remove' && isPointer ? 'remove' : 'held';
};

const DOTS = {
  corner: 'fill-canvas stroke-accent [r:calc(var(--screen-px)*6)]',
  held: 'fill-accent stroke-canvas [r:calc(var(--screen-px)*8)]',
  next: 'fill-ink-muted stroke-canvas [r:calc(var(--screen-px)*7)]',
  remove: 'fill-edge-break stroke-canvas [r:calc(var(--screen-px)*8)]',
};

const Dot = ({ at: { x, y }, look }: { readonly at: Point<'group'>; readonly look: keyof typeof DOTS }) => (
  <circle
    cx={x}
    cy={y}
    data-crop-dot={look}
    className={`stroke-[calc(var(--screen-px)*2.5)] ${DOTS[look]}`}
  />
);

/** Only a line for two points. There and back again, its dashes would fill each other's gaps. */
function outlinePath(picked: Picked): string {
  const [from, to] = picked;
  if (hasArea(picked)) return polygonPath(picked);
  return from && to ? segmentsPath([[from, to]]) : '';
}

interface PaleProps extends CropInHandProps {
  /** All of the group is pale without it. */
  readonly except?: Picked;
}

/** Another group is pale as a whole, until the pointer is on it and a click would take it in hand. */
export function NotInHand({ group, index }: CropInHandProps) {
  const isPointed = useHighlight(
    (now) => now?.kind === 'tile' && index.hasTile(now.tile) && index.tile(now.tile).group.id === group.id,
  );
  return isPointed ? null : <Pale group={group} index={index} />;
}

/** Takes most of the color from the tiles of a group, with their edges and strands. */
function Pale({ group, index, except }: PaleProps) {
  const id = `kept-${group.id}`;
  return (
    <>
      {except && (
        <clipPath id={id}>
          <path clipRule="evenodd" d={`${EVERYTHING}${polygonPath(except)}`} />
        </clipPath>
      )}
      <g
        data-crop-pale
        className="fill-canvas stroke-(length:--handle-width) stroke-canvas opacity-70"
        clipPath={except && `url(#${id})`}
      >
        {outlineIds(index, group).map((outline) => (
          <use key={outline} href={`#${outline}`} />
        ))}
      </g>
    </>
  );
}

/** Larger than any design. */
const EVERYTHING = 'M-1e6 -1e6H1e6V1e6H-1e6Z';

/** Undo and redo go through the first points, for as long as the tool is open. */
function useDraft(group: Group, picked: Picked): void {
  // biome-ignore lint/correctness/useExhaustiveDependencies: the first points can change without the group
  useLayoutEffect(() => {
    const draft = draftOf(group);
    if (draft || editorStore.getState().draft) editorStore.getState().setDraft(draft);
  }, [group, picked]);
  useLayoutEffect(() => () => editorStore.getState().setDraft(null), []);
}
