import { hasArea, type Picked } from '../../core/crop/pick.ts';
import type { Group } from '../../core/model/design.ts';
import { type CropAim, canBeCropped } from '../canvas/crop/aim.ts';
import { usePicked } from '../canvas/crop/picked.ts';
import { useHighlight } from '../canvas/highlights.ts';
import { sceneOf } from '../canvas/scene.ts';
import { useEditor } from '../store/editorStore.ts';
import { LINKED_GROUP } from '../text/messages.ts';
import { KeysLine, NextStep } from '../ui/hint.tsx';

/** What the tool for crops has to say at the bottom of the canvas. */
export function CropHints() {
  const { index } = useEditor(({ design }) => sceneOf(design));
  const id = useEditor(({ mode }) => (mode.kind === 'crop' ? mode.group : null));
  if (!id || !index.hasGroup(id)) return null;
  if (!canBeCropped(index, id)) return <NextStep>{LINKED_GROUP}</NextStep>;
  return <Hints group={index.group(id)} />;
}

function Hints({ group }: { readonly group: Group }) {
  const picked = usePicked(group);
  const does = useHighlight((now) => (now?.kind === 'crop' ? now.aim.does : null));
  const isAtPlace = useEditor(({ mode }) => mode.kind === 'crop' && mode.at !== null);
  const next = nextStep(picked, does);
  return (
    <>
      {next && <NextStep>{next}</NextStep>}
      <KeysLine>
        {isAtPlace
          ? 'The arrow keys go to the places around it, Enter crops as far as there, and Backspace takes a corner away.'
          : 'G goes to a place for a corner. The arrow keys move the view.'}
      </KeysLine>
    </>
  );
}

function nextStep(picked: Picked, does: CropAim['does'] | null): string | null {
  if (does === 'remove') return 'Click to take this corner away, or drag it to another point.';
  if (hasArea(picked)) return does === 'add' ? 'Click to crop as far as the dashed line.' : null;
  const missing = [
    'Pick three points or more around what you want to keep',
    'Pick two more points',
    'Pick one more point',
  ];
  return `${missing[picked.length]}.`;
}
