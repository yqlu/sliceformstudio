import { corpusText, type DesignName, forEachParallel, type Session } from '../harness.ts';
import type { Scenario } from '../scenario.ts';
import {
  type Action,
  type Case,
  type EdgeAt,
  type Files,
  GroupEditor,
  makeFile,
  NOTES,
  PIECES,
  runCases,
} from './joins.ts';

/** Every joined edge of these is broken from both sides. Each has one group. */
const SWEEP: readonly DesignName[] = [
  'starter/squares',
  'starter/hexagons',
  'starter/848',
  'starter/31212',
  'starter/penroserhomb',
];

const SWEEP_NOTES = {
  about:
    'Every joined edge of a design, clicked from both sides, starting from the file each time. Edges are [tile, edge] in the only group. Tiles are positions in that group before the break.',
  clicked: 'The edge that was clicked.',
  partner: 'The edge it was joined to.',
  joinsAt:
    'How many joins would go if the clicked tile, or its partner, were cut off from everything it still reaches through the other. "enclosed" means that this is every edge of the tile.',
  removed: 'The joins that went. All others stayed.',
  stays: 'Tiles left in group 0, in their new order.',
  leaves: 'Tiles of the new group 1, in their new order.',
  moved: 'How far each group moved on the canvas. Nothing else in the transforms changed.',
} as const;

const SWEEP_PAGE = `
window.breakEveryEdge = (text) => {
  const { list, round } = recorder;
  const load = () => { loadFromJson(JSON.parse(text), () => {}); return polylist[0]; };
  const linear = (m) => JSON.stringify([m[0][0], m[0][1], m[1][0], m[1][1]]);
  const joinsAt = (tile, other) => {
    const joins = tileBFS(other.this, tile.this, []).edgesToBreak.length / 2;
    return { joins, enclosed: joins === tile.edges.length };
  };
  const edgeCounts = list(load().tiles, (tile) => tile.edges.length);
  if (polylist.length !== 1) throw new Error('The design has several groups');
  const out = [];
  for (let t = 0; t < edgeCounts.length; t++) {
    for (let e = 0; e < edgeCounts[t]; e++) {
      const group = load();
      const edge = group.tiles[t].edges[e];
      if (!edge.joinedTo) continue;
      const tiles = list(group.tiles, (tile) => tile);
      const transforms = list(tiles, (tile) => JSON.stringify(tile.transform));
      const start = _.cloneDeep(group.transform);
      const where = (node) => [_.indexOf(tiles, node.parentNode.__data__), _.indexOf(node.parentNode.__data__.edges, node.__data__)];
      const partnerNode = edge.joinedTo.node;
      const before = recorder.joins(group);
      const row = {
        clicked: [t, e],
        partner: where(partnerNode),
        joinsAt: {
          clicked: joinsAt(tiles[t], partnerNode.parentNode.__data__),
          partner: joinsAt(partnerNode.parentNode.__data__, tiles[t]),
        },
      };
      edgeClick(edge.this);
      if (polylist.length !== 2) throw new Error('There should be two groups after a break');
      const members = list(polylist, (g) => list(g.tiles, (tile) => _.indexOf(tiles, tile)));
      const kept = new Set();
      list(polylist, (g, i) => list(recorder.joins(g), (j) => {
        kept.add(JSON.stringify([[members[i][j.a[0]], j.a[1]], [members[i][j.b[0]], j.b[1]]].sort((p, q) => p[0] - q[0] || p[1] - q[1])));
      }));
      const removed = [];
      list(before, (j) => { if (!kept.delete(JSON.stringify([j.a, j.b]))) removed.push([j.a, j.b]); });
      if (kept.size > 0) throw new Error('A break made a join');
      list(tiles, (tile, i) => {
        if (JSON.stringify(tile.transform) !== transforms[i]) throw new Error('A tile moved inside its group');
      });
      const moved = list(polylist, (g) => {
        if (linear(g.transform) !== linear(start)) throw new Error('A group turned');
        return [round(g.transform[0][2] - start[0][2]), round(g.transform[1][2] - start[1][2])];
      });
      out.push({
        ...row, removed, stays: members[0], leaves: members[1], moved: { stays: moved[0], leaves: moved[1] },
      });
    }
  }
  return out;
};`;

async function sweep(session: Session, design: DesignName): Promise<unknown> {
  const text = corpusText(design);
  const editor = await GroupEditor.open(session, text);
  try {
    await editor.app.page.addScriptTag({ content: SWEEP_PAGE });
    return await editor.app.read(`breakEveryEdge(${JSON.stringify(text)})`);
  } finally {
    await editor.close();
  }
}

const click = (...edges: EdgeAt[]): Action => ({ kind: 'clickEdges', edges });

/** Four squares in a row as group 1. Each tile's edge 3 is joined to the next one's edge 1. */
const ROW = [click([2, 0, 1], [1, 0, 3]), click([2, 0, 1], [1, 1, 3]), click([2, 0, 1], [1, 2, 3])] as const;

const CASES: readonly Case[] = [
  {
    name: 'two tiles, square clicked',
    about: 'Both tiles have one join, so the clicked tile leaves. Clicking both edges again joins them.',
    start: 'pieces',
    actions: [
      click([1, 0, 1], [0, 0, 4]),
      click([0, 1, 1]),
      { kind: 'trace' },
      click([6, 0, 1], [0, 0, 4]),
      { kind: 'trace' },
    ],
  },
  {
    name: 'two tiles, hexagon clicked',
    about: 'The same with the edge clicked from the other side, so the other tile leaves.',
    start: 'pieces',
    actions: [click([1, 0, 1], [0, 0, 4]), click([0, 0, 4]), { kind: 'trace' }],
  },
  {
    name: 'two tiles, clicked with the mouse',
    about:
      'The square lies on top and gets the click, but the app acts on the edge of the hexagon, because that comes first in the group.',
    start: 'pieces',
    actions: [click([1, 0, 1], [0, 0, 4]), { kind: 'clickWithMouse', edge: [0, 1, 1] }],
  },
  {
    name: 'row broken in the middle, left tile clicked',
    about: 'Only the clicked join goes, and two rows of two are left.',
    start: 'pieces',
    actions: [...ROW, click([1, 1, 3]), { kind: 'trace' }],
  },
  {
    name: 'row broken in the middle, right tile clicked',
    about: 'The same from the other side.',
    start: 'pieces',
    actions: [...ROW, click([1, 2, 1]), { kind: 'trace' }],
  },
  {
    name: 'row broken near its end, then again',
    about:
      'The new group goes to the end of the list each time. Groups keep the transform they had, plus the shift.',
    start: 'pieces',
    actions: [...ROW, click([1, 2, 3]), click([4, 0, 3]), click([4, 1, 1])],
  },
  {
    name: 'tie in a ring',
    about:
      'Both hexagons would lose three joins and neither is enclosed. The tile that was not clicked stays alone.',
    start: 'starter/hexagons',
    actions: [click([0, 0, 0]), { kind: 'trace' }],
  },
  {
    name: 'tie in a ring, other side',
    about: 'The same edge from the other side, with the other tile left alone.',
    start: 'starter/hexagons',
    actions: [click([0, 5, 4]), { kind: 'trace' }],
  },
  {
    name: 'clicked tile enclosed',
    about:
      'The square has all 4 edges joined and the octagon only 5 of 8. The octagon is cut off, although that takes more joins.',
    start: 'starter/848',
    actions: [click([0, 1, 0]), { kind: 'trace' }],
  },
  {
    name: 'partner enclosed',
    about: 'The same edge clicked from the octagon.',
    start: 'starter/848',
    actions: [click([0, 5, 5]), { kind: 'trace' }],
  },
  {
    name: 'both enclosed',
    about:
      'The square and the octagon in the middle both have every edge joined, so the one with fewer joins is cut off.',
    start: 'starter/848',
    actions: [click([0, 1, 1]), { kind: 'trace' }],
  },
  {
    name: 'both enclosed, other side',
    about: 'The same edge clicked from the octagon.',
    start: 'starter/848',
    actions: [click([0, 7, 4]), { kind: 'trace' }],
  },
];

/** Breaks the first join of the first group that has one, until none are left. */
async function breakEverything(session: Session, design: DesignName): Promise<object> {
  const editor = await GroupEditor.open(session, corpusText(design));
  try {
    const steps: object[] = [];
    for (;;) {
      const groups = await editor.groups();
      const g = groups.findIndex((group) => group.joins.length > 0);
      const join = groups[g]?.joins[0];
      if (!join) break;
      steps.push(await editor.perform(click([g, ...join.a])));
    }
    return {
      name: `every join of ${design}, one after another`,
      about: 'Each step breaks the first join of the first group that has any, clicked from its first tile.',
      start: design,
      canvasTransform: await editor.app.read('groupTools.canvasTransform()'),
      steps,
    };
  } finally {
    await editor.close();
  }
}

const scenario: Scenario = async (session) => {
  const files: Files = {};
  const cases = [await makeFile(session, files, PIECES)];
  cases.push(...(await runCases(session, files, CASES)));
  cases.push(await breakEverything(session, 'starter/squares'));
  cases.push(await breakEverything(session, 'starter/hexagons'));

  const sweeps: Record<string, unknown> = {};
  await forEachParallel(SWEEP, 5, async (design) => {
    sweeps[design] = await sweep(session, design);
  });
  const designs = Object.fromEntries(SWEEP.map((design) => [design, sweeps[design]]));
  return { notes: NOTES, files, cases, sweep: { notes: SWEEP_NOTES, designs } };
};
export default scenario;
