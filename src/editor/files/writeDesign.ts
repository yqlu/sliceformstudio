import { compactText } from '../../core/file/compactText.ts';
import { withIdsByPlace } from '../../core/file/ids.ts';
import { openDesign } from '../../core/file/openDesign.ts';
import { saveDesign } from '../../core/file/saveDesign.ts';
import type { Affine } from '../../core/geometry/space.ts';
import type { Design } from '../../core/model/design.ts';
import { sameData } from '../../core/model/sameData.ts';

interface WrittenDesign {
  /** For a .slfm file. */
  readonly text: string;
  /** Whether opening it gives the same design again. Otherwise it is only good for finding out what went wrong. */
  readonly isSound: boolean;
}

export function writeDesign(design: Design, view: Affine<'canvas', 'screen'>): WrittenDesign {
  try {
    const text = saveDesign(design, view);
    return { text, isSound: opensAs(design, text) };
  } catch {
    return { text: compactText(design), isSound: false };
  }
}

function opensAs(design: Design, text: string): boolean {
  let next = 0;
  const opened = openDesign(text, () => `${next++}`);
  return opened.ok && sameData(withIdsByPlace(opened.value), withIdsByPlace(design));
}
