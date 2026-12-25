import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { withIdsByPlace } from '../../src/core/file/ids.ts';
import { validateDesign } from '../../src/core/model/validate.ts';
import { openSaved } from '../support/savedFile.ts';

// What is wrong with the positions in an exact group is in exactGroup.test.ts.

/** A square, a rectangle, a parallelogram, a hexagon and others. The first group is exact. */
const SOUND = withIdsByPlace(
  openSaved(readFileSync(new URL('../files/version-1.slfm', import.meta.url), 'utf8')),
);

// biome-ignore lint/suspicious/noExplicitAny: it is about designs that the types don't allow
type Broken = any;

test.each<[string, (design: Broken) => void, readonly string[]]>([
  ['nothing', () => {}, []],
  [
    'ids that are used twice',
    ({ palette, groups, colors }) => {
      palette[6].id = palette[5].id;
      groups[1].id = groups[0].id = 'group';
      groups[1].joins = [];
      colors[1].id = colors[0].id;
    },
    ['Tile definition id 5 is used twice', 'Group id group is used twice', 'Color id 0 is used twice'],
  ],
  [
    'a group without tiles',
    ({ groups }) => groups.push({ ...groups[1], id: 'x', tiles: [], joins: [], crop: null }),
    ['Group x has no tiles'],
  ],
  [
    'a missing definition, once',
    ({ palette }) => palette.splice(3, 1),
    ['Tile 2.0 uses missing definition 3'],
  ],
  [
    'strands of a tile that end on missing edges',
    ({ groups }) =>
      Object.assign(groups[1].tiles[1].ownStrands[0], { start: { edge: 4 }, end: { edge: -1 } }),
    [
      'A strand of tile 1.1 refers to missing edge 4 of tile 1.1',
      'A strand of tile 1.1 refers to missing edge -1 of tile 1.1',
    ],
  ],
  [
    'joins and links of missing tiles and edges',
    ({ groups, links }) => {
      groups[1].joins[0].a.tile = 'gone';
      groups[1].joins[0].b.edge = 4;
      links[0].b.edge = 6;
    },
    [
      'A join in group 1 refers to missing tile gone',
      'A join in group 1 refers to missing edge 4 of tile 1.1',
      'A link refers to missing edge 6 of tile 2.0',
    ],
  ],
  [
    'a join with a tile of another group',
    ({ groups }) => (groups[1].joins[0].b = { tile: '0.0', edge: 0 }),
    ['A join in group 1 refers to tile 0.0 of another group'],
  ],
  ['an edge with two partners', ({ links }) => (links[0].a.edge = 0), ['Edge 1.0/0 is joined twice']],
  [
    'crops that are no convex polygons',
    ({ groups }) => {
      const { corners } = groups[1].crop;
      groups[0].crop = { isOn: true, corners: corners.slice(0, 2) };
      groups[1].crop.corners = corners.toReversed();
      groups[2].crop = { isOn: false, corners: [...corners, { x: -10, y: 0 }] };
    },
    [0, 1, 2].map((group) => `The crop of group ${group} is not a convex polygon`),
  ],
  [
    'several groups with one color',
    ({ colors }) => (colors[1].color = colors[0].color),
    ['There are several groups with the color #FF9800'],
  ],
  [
    'painted strands that are not there',
    ({ colors: [{ strips }] }) => {
      strips[0][0].tile = 'gone';
      strips[1][0].part = [0.5, 0.25];
      strips[2][0].strand = -1;
    },
    [
      'Color #FF9800 refers to missing tile gone',
      'Color #FF9800 refers to impossible part 0.5 to 0.25 of a strand',
      'Color #FF9800 refers to impossible strand -1',
    ],
  ],
])('validateDesign finds %s', (_, breakIt, problems) => {
  const design = structuredClone(SOUND);
  breakIt(design);
  expect(validateDesign(design)).toEqual(problems);
});
