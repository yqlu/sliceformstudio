import type { Scenario } from '../scenario.ts';
import {
  type Action,
  type Case,
  type EdgeAt,
  type Files,
  GAPPED_RHOMBI,
  makeFile,
  NOTES,
  PIECES,
  runCases,
} from './joins.ts';

const click = (...edges: EdgeAt[]): Action => ({ kind: 'clickEdges', edges });

/** What a user has to do before the Planar switch can be turned off. */
const PLANAR_OFF = [
  { kind: 'setSwitch', name: 'nonPlanarBeta', on: true },
  { kind: 'setSwitch', name: 'planar', on: false },
] as const satisfies readonly Action[];
const PLANAR_ON: Action = { kind: 'setSwitch', name: 'planar', on: true };

/** Four squares in a row as group 1. Each tile's edge 3 is joined to the next one's edge 1. */
const ROW = [click([2, 0, 1], [1, 0, 3]), click([2, 0, 1], [1, 1, 3]), click([2, 0, 1], [1, 2, 3])] as const;

/** The row bent into a cylinder. */
const CYLINDER = [...ROW, ...PLANAR_OFF, click([1, 0, 1], [1, 3, 3])] as const;

const CASES: readonly Case[] = [
  {
    name: 'cylinder',
    about:
      'The two ends of a row of squares are joined where they are, and strips run on from one end to the other.',
    start: 'pieces',
    actions: [
      ...CYLINDER,
      { kind: 'trace', cutTemplate: true },
      { kind: 'copyGroup', group: 1 },
      { kind: 'trace' },
      { kind: 'saveAndOpen' },
      { kind: 'trace' },
    ],
  },
  {
    name: 'cylinder broken at the non-planar join',
    about: 'The row does not open up. One tile is cut out, so the opposite join goes too.',
    start: 'pieces',
    actions: [...CYLINDER, click([1, 0, 1]), { kind: 'trace' }],
  },
  {
    name: 'cylinder broken at the non-planar join, other side',
    about: 'The same join clicked from the last tile.',
    start: 'pieces',
    actions: [...CYLINDER, click([1, 3, 3])],
  },
  {
    name: 'cylinder broken at the non-planar join, with the mouse',
    about:
      'The mouse is on the edge of the last tile, far away from its partner. The first tile is still the one that counts.',
    start: 'pieces',
    actions: [
      ...CYLINDER,
      // a triangle lies over the end of the row
      { kind: 'moveGroup', group: 2, by: [90, 100] },
      { kind: 'clickWithMouse', edge: [1, 3, 3] },
    ],
  },
  {
    name: 'cylinder broken at a planar join',
    about: 'One of the two tiles in the middle is cut out. The other three stay linked through the ends.',
    start: 'pieces',
    actions: [...CYLINDER, click([1, 1, 3]), { kind: 'trace' }],
  },
  {
    name: 'one tile joined to itself',
    about: 'Joining both pairs of opposite edges of a square makes closed strips.',
    start: 'pieces',
    actions: [
      ...PLANAR_OFF,
      click([1, 0, 0], [1, 0, 2]),
      { kind: 'trace' },
      click([1, 0, 1], [1, 0, 3]),
      { kind: 'trace' },
      { kind: 'copyGroup', group: 1 },
      { kind: 'saveAndOpen' },
    ],
  },
  {
    name: 'breaking a tile joined to itself',
    about:
      'Fails halfway. The join is gone, but the list of joins that is saved still has it, so it is back in the saved file.',
    start: 'pieces',
    actions: [
      ...PLANAR_OFF,
      click([1, 0, 0], [1, 0, 2]),
      click([1, 0, 0]),
      { kind: 'saveAndOpen' },
      click([1, 0, 1], [0, 0, 4]),
    ],
  },
  {
    name: 'breaking a tile joined to itself in a row',
    about:
      'The tile also loses the joins to its neighbours, but stays in their group. All of these joins are back in the saved file.',
    start: 'pieces',
    actions: [
      click([2, 0, 1], [1, 0, 3]),
      click([2, 0, 1], [1, 1, 3]),
      ...PLANAR_OFF,
      click([1, 1, 0], [1, 1, 2]),
      click([1, 1, 0]),
      { kind: 'saveAndOpen' },
    ],
  },
  {
    name: 'two groups',
    about:
      'Nothing moves on the canvas, but the groups become one. Afterwards the group still counts as connected in planar mode.',
    start: 'pieces',
    actions: [
      ...PLANAR_OFF,
      click([1, 0, 1], [0, 0, 4]),
      { kind: 'trace' },
      PLANAR_ON,
      click([0, 1, 3], [0, 0, 1]),
      click([0, 1, 1]),
      { kind: 'trace' },
    ],
  },
  {
    name: 'two groups, both of them turned',
    about:
      'The moving group gets new tile transforms that keep it in place, relative to the clicked tile of the other.',
    start: 'pieces',
    actions: [
      click([2, 0, 1], [1, 0, 3]),
      { kind: 'rotateGroup', vertex: [1, 0, 1], path: [[430, 140]] },
      { kind: 'rotateGroup', vertex: [0, 0, 2], path: [[250, 40]] },
      ...PLANAR_OFF,
      click([1, 1, 3], [0, 0, 4]),
      click([0, 0, 1], [1, 0, 2]),
      { kind: 'trace' },
    ],
  },
  {
    name: 'lengths in non-planar mode',
    about:
      'Edges of 34.8 and 50 px. Two groups are refused as in planar mode, but inside one group the lengths are not compared.',
    start: 'starter/57',
    actions: [
      { kind: 'clearCanvas' },
      { kind: 'place', polygonID: 4, drop: [400, 200] },
      { kind: 'place', polygonID: 5, drop: [600, 200] },
      ...PLANAR_OFF,
      click([1, 0, 0], [0, 0, 1]),
      PLANAR_ON,
      click([1, 0, 2], [0, 0, 1]),
      { kind: 'setSwitch', name: 'planar', on: false },
      click([0, 1, 0], [0, 0, 4]),
      { kind: 'trace' },
      { kind: 'saveAndOpen' },
    ],
  },
  {
    name: 'edges that already touch',
    about:
      'The second square is dragged next to the first and joined with Planar off. The join is not planar until it is copied or saved, because planar is then worked out again.',
    start: 'pieces',
    actions: [
      { kind: 'moveGroup', group: 2, by: [-44, 0] },
      ...PLANAR_OFF,
      click([2, 0, 1], [1, 0, 3]),
      { kind: 'copyGroup', group: 1 },
      { kind: 'saveAndOpen' },
    ],
  },
  {
    name: 'closing a gap by hand',
    about:
      'The ring that misses by 1.57 px. With Planar off the last pair can be joined, and stays non-planar.',
    start: 'gapped rhombi',
    actions: [
      click([1, 0, 0], [0, 0, 1]),
      click([1, 0, 0], [0, 1, 1]),
      ...PLANAR_OFF,
      click([0, 0, 0], [0, 2, 1]),
      { kind: 'saveAndOpen' },
    ],
  },
  {
    name: 'onto a joined edge, one group',
    about:
      'The second edge clicked is already joined. It changes partners, and its old partner still points to it ("oneWay"). Strip view then does not open, and gives no message.',
    start: 'pieces',
    actions: [
      ...ROW,
      ...PLANAR_OFF,
      click([1, 0, 0], [1, 1, 1]),
      { kind: 'trace' },
      { kind: 'saveAndOpen' },
      { kind: 'trace' },
    ],
  },
  {
    name: 'onto a joined edge, two groups',
    about: 'The same with the first edge in another group.',
    start: 'pieces',
    actions: [
      click([2, 0, 1], [1, 0, 3]),
      ...PLANAR_OFF,
      click([2, 0, 2], [1, 0, 3]),
      { kind: 'trace' },
      { kind: 'saveAndOpen' },
    ],
  },
  {
    name: 'Rampart copied',
    about: 'Eight non-planar joins, copied with their group. They also survive saving.',
    start: 'gallery/rampart',
    actions: [{ kind: 'copyGroup', group: 0 }, { kind: 'trace' }, { kind: 'saveAndOpen' }],
  },
  {
    name: 'Rampart broken at a non-planar join',
    about: 'Works like any other join.',
    start: 'gallery/rampart',
    actions: [click([0, 4, 7])],
  },
  {
    name: 'non-planar switch in use',
    about:
      'It cannot be turned off while there are non-planar joins. Once it is off, the Planar switch is hidden but keeps its setting, so joins are still non-planar.',
    start: 'pieces',
    actions: [
      ...PLANAR_OFF,
      click([1, 0, 1], [0, 0, 4]),
      { kind: 'setSwitch', name: 'nonPlanarBeta', on: false },
      click([0, 1, 1]),
      { kind: 'setSwitch', name: 'nonPlanarBeta', on: false },
      click([1, 0, 1], [0, 0, 4]),
      { kind: 'saveAndOpen' },
    ],
  },
  {
    name: 'inference switch in use',
    about: 'It cannot be turned off while a tile in the palette has an inferred motif.',
    start: 'starter/6434',
    actions: [
      { kind: 'setSwitch', name: 'inferBeta', on: true },
      { kind: 'setMotif', polygonID: 2, motif: 'Infer' },
      { kind: 'setSwitch', name: 'inferBeta', on: false },
      { kind: 'setMotif', polygonID: 2, motif: 'Star', params: [70, 1] },
      { kind: 'setSwitch', name: 'inferBeta', on: false },
    ],
  },
  {
    name: 'cropping switch in use',
    about: 'It says that the selection will be reset, but the strips are still cropped.',
    start: 'gallery/foliage',
    actions: [
      { kind: 'trace' },
      { kind: 'setSwitch', name: 'croppingBeta', on: false },
      { kind: 'trace' },
      { kind: 'saveAndOpen' },
    ],
  },
];

const scenario: Scenario = async (session) => {
  const files: Files = {};
  const made = [await makeFile(session, files, PIECES), await makeFile(session, files, GAPPED_RHOMBI)];
  return { notes: NOTES, files, cases: [...made, ...(await runCases(session, files, CASES))] };
};
export default scenario;
