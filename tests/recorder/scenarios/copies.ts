import type { Scenario } from '../scenario.ts';
import {
  type Action,
  type Case,
  type EdgeAt,
  type Files,
  makeFile,
  NOTES,
  PIECES,
  runCases,
} from './joins.ts';

const click = (...edges: EdgeAt[]): Action => ({ kind: 'clickEdges', edges });

const CASES: readonly Case[] = [
  {
    name: 'break a ring, join the rest to the tile',
    about: 'Joining the same two edges again restores all five joins. The tiles are in another order.',
    start: 'starter/848',
    actions: [click([0, 1, 0]), click([1, 1, 0], [0, 0, 5]), { kind: 'trace' }],
  },
  {
    name: 'break a ring, join the tile to the rest',
    about: 'The same with the edges clicked in the other order.',
    start: 'starter/848',
    actions: [click([0, 1, 0]), click([0, 0, 5], [1, 1, 0]), { kind: 'trace' }],
  },
  {
    name: 'copy a tile twice',
    about:
      'Copies go to the end of the list. The original stays selected and both copies land in the same place. The groups after a deleted one shift down.',
    start: 'pieces',
    actions: [
      { kind: 'copyGroup', group: 0 },
      { kind: 'copyGroup', group: 0 },
      { kind: 'deleteGroup', group: 7 },
      { kind: 'deleteGroup', group: 0 },
      { kind: 'copyGroup', group: 6 },
    ],
  },
  {
    name: 'copy at another zoom level',
    about: 'The shift is taken from the size on the screen, so the same tile moves further when zoomed in.',
    start: 'pieces',
    actions: [
      { kind: 'zoom', to: 'original' },
      { kind: 'copyGroup', group: 0 },
      { kind: 'zoom', to: 'fit' },
      { kind: 'copyGroup', group: 0 },
    ],
  },
  {
    name: 'copy a design and join the copy to it',
    about: 'Seven hexagons and their copy. Both have the same strips until they are joined.',
    start: 'starter/hexagons',
    actions: [
      { kind: 'copyGroup', group: 0 },
      { kind: 'trace' },
      click([1, 0, 4], [0, 0, 4]),
      { kind: 'trace' },
      { kind: 'saveAndOpen' },
    ],
  },
  {
    name: 'copy a design and join it to the copy',
    about: 'The same edges in the other order.',
    start: 'starter/hexagons',
    actions: [{ kind: 'copyGroup', group: 0 }, click([0, 0, 4], [1, 0, 4]), { kind: 'trace' }],
  },
  {
    name: 'break, copy both parts, join the copies',
    about: 'Breaking or joining a copy does not touch the original.',
    start: 'starter/848',
    actions: [
      click([0, 1, 0]),
      { kind: 'copyGroup', group: 0 },
      { kind: 'copyGroup', group: 1 },
      click([2, 0, 5], [3, 1, 0]),
      click([2, 1, 0]),
      { kind: 'deleteGroup', group: 1 },
      { kind: 'trace' },
    ],
  },
  {
    name: 'copy after dragging a group to the front',
    about: 'Dragging draws a group on top of the others but does not change its place in the list.',
    start: 'pieces',
    actions: [
      { kind: 'moveGroup', group: 0, by: [30, 60] },
      { kind: 'copyGroup', group: 2 },
      { kind: 'moveGroup', group: 3, by: [-20, 90] },
      { kind: 'saveAndOpen' },
    ],
  },
  {
    name: 'tile definitions',
    about:
      'A copied definition goes to the end of the palette. One that is in use on the canvas cannot be deleted, also when the tile is part of a group.',
    start: 'starter/6434',
    actions: [
      { kind: 'copyDefinition', polygonID: 2 },
      { kind: 'deleteDefinition', polygonID: 2 },
      { kind: 'deleteDefinition', polygonID: 4 },
      { kind: 'copyDefinition', polygonID: 3 },
      { kind: 'clearCanvas' },
      { kind: 'deleteDefinition', polygonID: 2 },
      { kind: 'place', polygonID: 5, drop: [500, 200] },
      { kind: 'deleteDefinition', polygonID: 5 },
      { kind: 'deleteGroup', group: 0 },
      { kind: 'deleteDefinition', polygonID: 5 },
    ],
  },
];

const scenario: Scenario = async (session) => {
  const files: Files = {};
  const pieces = await makeFile(session, files, PIECES);
  return { notes: NOTES, files, cases: [pieces, ...(await runCases(session, files, CASES))] };
};
export default scenario;
