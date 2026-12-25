import { expect } from 'vitest';
import { openDesign } from '../../src/core/file/openDesign.ts';
import { saveDesign } from '../../src/core/file/saveDesign.ts';
import { identity } from '../../src/core/geometry/space.ts';
import type { Design } from '../../src/core/model/design.ts';
import { idSource } from './compare.ts';

/** What the strings in a field of a design are ids of. In a list, those are the ids of its items. */
const ID_FIELDS: Readonly<Record<string, 'def' | 'group' | 'tile' | 'color'>> = {
  palette: 'def',
  def: 'def',
  groups: 'group',
  group: 'group',
  tiles: 'tile',
  tile: 'tile',
  colors: 'color',
  color: 'color',
};

/**
 * A copy of `value` with the place of a tile, group, definition or color where its id was. So designs that only differ
 * in their ids become equal. JSON has no -0, so that becomes 0.
 */
export function withoutIds(design: Design, value: unknown = design): unknown {
  const places = (of: string, items: readonly { readonly id: string }[]) =>
    new Map(items.map(({ id }, i) => [id, `${of} ${i}`]));
  const names = {
    def: places('def', design.palette),
    group: places('group', design.groups),
    tile: places(
      'tile',
      design.groups.flatMap(({ tiles }) => tiles.map(({ id }) => ({ id }))),
    ),
    color: places('color', design.colors),
  };
  const plain = (part: unknown, of?: keyof typeof names): unknown => {
    if (typeof part === 'number') return part + 0;
    if (typeof part === 'string') return (of && names[of].get(part)) ?? part;
    if (typeof part !== 'object' || part === null) return part;
    if (Array.isArray(part)) return part.map((item) => plain(item, of));
    // Traced strands, by tile.
    if (part instanceof Map) return [...part].map(([tile, strands]) => [plain(tile, 'tile'), plain(strands)]);
    return Object.fromEntries(
      Object.entries(part).map(([key, field]) => [key, plain(field, key === 'id' ? of : ID_FIELDS[key])]),
    );
  };
  return plain(value);
}

/** The text of a file, with a view that nobody looks at. */
export const savedText = (design: Design): string => saveDesign(design, identity());

export function openSaved(text: string): Design {
  const opened = openDesign(text, idSource('opened'));
  if (!opened.ok) throw new Error(`Could not open the file: ${JSON.stringify(opened.error)}`);
  return opened.value;
}

/** Saves the design, opens the file, and returns what is in it, which has to be the same design. */
export function expectSameAfterSaving(design: Design): Design {
  const text = savedText(design);
  const opened = openSaved(text);
  expect(withoutIds(opened)).toStrictEqual(withoutIds(design));
  expect(savedText(opened)).toBe(text);
  return opened;
}
