import { indexDesign } from '../../../core/model/designIndex.ts';
import { type Strand, segmentsOf } from '../../../core/pattern/strand.ts';
import { strandsIn } from '../../../core/pattern/strandsIn.ts';
import { matrix, segmentsPath } from '../../drawing/paths.ts';
import { lastRun } from '../../store/adjusting.ts';
import { useEditor } from '../../store/editorStore.ts';
import { sceneOf } from '../scene.ts';
import { InCrops } from './InCrops.tsx';

/** How the lines were that the last run has moved. */
export function OldLines() {
  const design = useEditor((state) => state.design);
  const adjusting = useEditor((state) => state.adjusting);
  const run = lastRun(adjusting, design);
  // Once someone goes on with the list, they are only in the way.
  if (!run || run.made === run.before || run.relations !== adjusting.relations) return null;
  const { index, tiles } = sceneOf(design);
  const [was, is] = [strandsIn(indexDesign(run.before)), strandsIn(index)];
  // Inferred tiles that were alike can be different now.
  const keyOf = ({ id }: (typeof tiles)[number]['placed']) => `${was.of(id).id}-${is.of(id).id}`;
  const paths = new Map(
    tiles.map(({ placed }) => [
      keyOf(placed),
      missingPath(was.of(placed.id).strands, is.of(placed.id).strands),
    ]),
  );
  return (
    <g data-before className="stroke-[calc(var(--screen-px)*1.25)] stroke-strand-before">
      <defs>{[...paths].map(([key, path]) => path && <path key={key} id={`before-${key}`} d={path} />)}</defs>
      <InCrops tiles={tiles.filter(({ placed }) => paths.get(keyOf(placed)))} name="before-in">
        {({ placed, toCanvas }) => <use href={`#before-${keyOf(placed)}`} transform={matrix(toCanvas)} />}
      </InCrops>
    </g>
  );
}

const known = new WeakMap<readonly Strand[], WeakMap<readonly Strand[], string>>();

/** All straight pieces that are somewhere else now. The others would only hide the lines that are there. */
function missingPath(before: readonly Strand[], after: readonly Strand[]): string {
  if (before === after) return '';
  const paths = known.get(before) ?? new WeakMap<readonly Strand[], string>();
  known.set(before, paths);
  const pieces = (strands: readonly Strand[]) =>
    strands.flatMap(({ vertices }) => segmentsOf(vertices).map((piece) => segmentsPath([piece])));
  let path = paths.get(after);
  if (path === undefined) {
    const still = new Set(pieces(after));
    path = pieces(before)
      .filter((piece) => !still.has(piece))
      .join('');
    paths.set(after, path);
  }
  return path;
}
