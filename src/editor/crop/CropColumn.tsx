import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { hasArea, isSamePicked, type Picked, throughOuterCenters } from '../../core/crop/pick.ts';
import { roundTo } from '../../core/geometry/numeric.ts';
import type { Group } from '../../core/model/design.ts';
import type { DesignIndex } from '../../core/model/designIndex.ts';
import { mmOnPaper } from '../../core/trace/paper.ts';
import { removeCrop, switchCrops } from '../actions/crop.ts';
import { leaveTool } from '../actions/tools.ts';
import { canBeCropped } from '../canvas/crop/aim.ts';
import { pick, usePicked } from '../canvas/crop/picked.ts';
import { endHighlight, highlight, useHighlight } from '../canvas/highlights.ts';
import { sceneOf } from '../canvas/scene.ts';
import { editorStore, useEditor } from '../store/editorStore.ts';
import { LINKED_GROUP } from '../text/messages.ts';
import { pieceWith } from '../tracing/crops.ts';
import { Button } from '../ui/button.tsx';
import { Checkbox } from '../ui/checkbox.tsx';
import { HELP, LABEL } from '../ui/field.ts';
import { ToolColumn } from '../ui/tool-column.tsx';

export function CropColumn() {
  const { index } = useEditor(({ design }) => sceneOf(design));
  const id = useEditor(({ mode }) => (mode.kind === 'crop' ? mode.group : null));
  return (
    <ToolColumn title="Crop" onDone={leaveTool.run}>
      {id && index.hasGroup(id) && <AboutGroup group={index.group(id)} index={index} />}
    </ToolColumn>
  );
}

interface AboutGroupProps {
  readonly group: Group;
  readonly index: DesignIndex;
}

function AboutGroup({ group, index }: AboutGroupProps) {
  const { id, crop } = group;
  const isPossible = canBeCropped(index, id);
  return (
    <>
      {isPossible && (
        <Section>
          <OuterCenters group={group} index={index} />
        </Section>
      )}
      {isPossible && <Numbers group={group} />}
      <Section>
        {crop && (
          // biome-ignore lint/a11y/noLabelWithoutControl: the checkbox is inside the label
          <label className="flex min-h-7 items-center gap-2 pointer-coarse:min-h-control">
            <Checkbox label="Crop" isOn={crop.isOn} onChange={(isOn) => switchCrops(isOn, id)} />
            <span className={LABEL}>Crop</span>
          </label>
        )}
        <p className={HELP}>
          {isPossible
            ? 'Point at a tile for its center, at an edge for its middle, or at a corner.'
            : LINKED_GROUP}
        </p>
        {index.design.groups.length > 1 && (
          <p className={HELP}>Each group has its own crop. Click another group to go on with that.</p>
        )}
      </Section>
      {crop && (
        <div className="mt-auto border-line border-t p-3">
          <Button className="w-full" onClick={() => removeCrop(id)}>
            Remove crop
          </Button>
        </div>
      )}
    </>
  );
}

const Section = ({ children }: { readonly children: ReactNode }) => (
  <div className="flex flex-col gap-2 border-line border-b p-3">{children}</div>
);

/** The crop that most cropped designs have, with one click. */
function OuterCenters({ group, index }: AboutGroupProps) {
  const next = useMemo(() => throughOuterCenters(index, group.id), [index, group.id]);
  const isThere = next !== null && group.crop?.isOn === true && isSamePicked(group.crop.corners, next);
  const show = () =>
    next && !isThere && highlight({ kind: 'crop', group: group.id, aim: { does: 'add', at: null, next } });
  const hide = () => endHighlight('crop');
  return (
    <Button
      className="h-auto min-h-control w-full py-1 whitespace-normal"
      disabled={!next || isThere}
      // React says "enter" before the canvas hears that the pointer has left it, and takes its own marks away.
      onPointerOver={show}
      onPointerOut={hide}
      onFocus={show}
      onBlur={hide}
      onClick={() => {
        hide();
        if (next) pick(editorStore, group.id, next);
      }}
    >
      Through the outer centers
    </Button>
  );
}

/**
 * ms that the pointer has to rest before strips are worked out. With 1,160 tiles, that takes up to 140 ms in Firefox, and nobody
 * should feel it on the way to another place.
 */
const pauseFor = ({ tiles }: Group): number => Math.max(100, tiles.length / 2);

/** Those of what a click would make, if there is something to click. */
function Numbers({ group }: { readonly group: Group }) {
  const design = useEditor((state) => state.design);
  const picked = usePicked(group);
  const next = useHighlight((now) =>
    now?.kind === 'crop' && now.group === group.id && now.aim.does !== 'remove' ? now.aim.next : null,
  );
  const shown = useSettled(next ?? picked, pauseFor(group));
  const { palette, settings } = design;
  // biome-ignore lint/correctness/useExhaustiveDependencies: only these parts of the design count
  const all = useMemo(() => pieceWith(design, group.id, null), [group.tiles, palette]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only these parts of the design count
  const piece = useMemo(
    () => (hasArea(shown) ? pieceWith(design, group.id, shown) : all),
    [group.tiles, palette, settings.extension, shown, all],
  );
  const mm = (length: number) => roundTo(mmOnPaper(length, settings), 1);
  return (
    <Section>
      <dl className="grid grid-cols-2 gap-2 column:grid-cols-1">
        <Entry name="Strips">
          {hasArea(shown) ? `${piece.strips} of ${all.strips}` : String(all.strips)}
        </Entry>
        <Entry name="Finished piece">
          {piece.size ? `${mm(piece.size.length)} × ${mm(piece.size.width)} mm` : '–'}
        </Entry>
      </dl>
    </Section>
  );
}

const Entry = ({ name, children }: { readonly name: string; readonly children: string }) => (
  <div>
    <dt className="text-ink-muted text-small">{name}</dt>
    <dd className="font-medium tabular-nums select-text">{children}</dd>
  </div>
);

function useSettled(value: Picked, pause: number): Picked {
  const [settled, settle] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => settle(value), pause);
    return () => clearTimeout(timer);
  }, [value, pause]);
  return settled;
}
