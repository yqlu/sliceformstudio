import { Fragment, type ReactNode } from 'react';
import { cropOf } from '../../../core/crop/crop.ts';
import { matrix, polygonPath } from '../../drawing/paths.ts';
import type { SceneTile } from '../scene.ts';

interface InCropsProps {
  readonly tiles: readonly SceneTile[];
  /** Different for each part of the drawing that uses this. */
  readonly name: string;
  readonly children: (tile: SceneTile) => ReactNode;
}

/** Draws something on tiles, but nothing where a crop has cut the motif off. */
export function InCrops({ tiles, name, children }: InCropsProps) {
  const groups = new Set(tiles.map(({ placed }) => placed.group));
  return [...groups].map((group) => {
    const crop = cropOf(group);
    const own = tiles.filter(({ placed }) => placed.group === group);
    const id = `${name}-${group.id}`;
    const drawn = own.map((tile) => <Fragment key={tile.placed.id}>{children(tile)}</Fragment>);
    if (!crop) return <Fragment key={group.id}>{drawn}</Fragment>;
    return (
      <g key={group.id} clipPath={`url(#${id})`}>
        <clipPath id={id}>
          <path d={polygonPath(crop)} transform={matrix(group.toCanvas)} />
        </clipPath>
        {drawn}
      </g>
    );
  });
}
