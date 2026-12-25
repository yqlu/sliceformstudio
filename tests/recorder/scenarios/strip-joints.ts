import type { Session } from '../harness.ts';
import type { Scenario } from '../scenario.ts';
import { buildPair, type DesignCase, type SavedDesign, type StrandInput, traceDesign } from './over-under.ts';

type Side = 'bottom' | 'left' | 'top' | 'right';
/** x on the bottom and top of the tile, y on the left and right, from -25 to 25. */
type EdgePoint = readonly [side: Side, at: number];

const SIDES: readonly Side[] = ['bottom', 'left', 'top', 'right'];

const strand = (start: EdgePoint, end: EdgePoint, via: StrandInput['via'] = []): StrandInput => {
  const edge = ([side]: EdgePoint) => SIDES.indexOf(side);
  const proportion = ([side, at]: EdgePoint) => 0.5 + (side === 'bottom' || side === 'left' ? at : -at) / 50;
  return { edges: [edge(start), edge(end)], proportions: [proportion(start), proportion(end)], via };
};

/** From the left edge to the right one, both at y = 0. */
const across = (...via: StrandInput['via']): StrandInput => strand(['left', 0], ['right', 0], via);
/** Gives the other strands something to cross. */
const UPRIGHT = strand(['bottom', 6], ['top', 6]);

const bent = (y: number, rise: number, direction: 'right' | 'left'): StrandInput => {
  const other = direction === 'right' ? 'left' : 'right';
  return strand([other, y], [direction, y], [[0, y - rise]]);
};

type Join = readonly [readonly [tile: number, edge: number], readonly [tile: number, edge: number]];

interface JointCase extends DesignCase {
  /** `pair`: two tiles side by side. `ring`: also joined at their outer sides. `alone`: the left tile only. */
  readonly layout: 'pair' | 'ring' | 'alone' | 'alone, joined to itself';
}

const CASES: readonly JointCase[] = [
  {
    name: 'matching',
    about:
      'In the middle of the shared edge, five strands of the left tile meet five of the right one. A strand goes on in the one with the nearest angle, but only if that also finds it the nearest. Strand 6 on the left and 4 on the right are left over and end there. Strands 4 and 5 on the left meet higher up, where the right tile has nothing, and bounce into each other.',
    layout: 'pair',
    left: [
      strand(['top', 15], ['right', 0]),
      strand(['top', -10], ['right', 0]),
      strand(['left', 0], ['right', 0]),
      strand(['bottom', 0], ['right', 0]),
      strand(['top', 5], ['right', -15]),
      strand(['left', -20], ['right', -15]),
      strand(['left', 10], ['right', 0]),
    ],
    right: [
      strand(['left', 0], ['bottom', -14]),
      strand(['left', 0], ['right', 2]),
      strand(['left', 0], ['bottom', 12]),
      strand(['left', 0], ['top', 2]),
      strand(['left', 0], ['right', 9]),
    ],
  },
  {
    name: 'loop creased at the seam',
    about: 'The loop is closed where it has a crease anyway. Its first segment is repeated at the end.',
    layout: 'ring',
    left: [across([0, -10]), UPRIGHT],
    right: [across([0, -10]), UPRIGHT],
  },
  {
    name: 'loop straight at the seam',
    about: 'The loop is closed in the middle of a straight stretch, and gets a crease there.',
    layout: 'ring',
    left: [across([-15, 0], [0, -10], [15, 0]), UPRIGHT],
    right: [across([-15, 0], [0, -10], [15, 0]), UPRIGHT],
  },
  {
    name: 'loop without creases',
    about: 'The only segment is the whole loop, so repeating it makes the strip twice as long.',
    layout: 'ring',
    left: [across(), UPRIGHT],
    right: [across(), UPRIGHT],
  },
  {
    name: 'loop of one strand',
    about:
      'A tile joined to itself, with a strand that crosses nothing where it meets its own other end. Strip view fails to open.',
    layout: 'alone, joined to itself',
    left: [across([0, -10]), UPRIGHT],
    right: [UPRIGHT],
  },
  {
    name: 'nearly straight strands',
    about:
      'Corners of about 3.0, 3.0, 3.9 and 4.1 degrees. Those under 4 degrees are removed, except in strand 1, which runs to the left: its direction goes from just over -180 to just under 180 degrees.',
    layout: 'alone',
    left: [
      bent(-18, 0.655, 'right'),
      bent(-6, 0.655, 'left'),
      bent(6, 0.85, 'right'),
      bent(18, 0.9, 'right'),
      UPRIGHT,
    ],
    right: [UPRIGHT],
  },
];

async function build(session: Session, design: JointCase): Promise<string> {
  const saved = JSON.parse(await buildPair(session, design)) as SavedDesign;
  const group = saved.polylist[0];
  if (!group) throw new Error('There is no group');
  const bothWays = ([a, b]: Join): Join[] => [
    [a, b],
    [b, a],
  ];
  const [left, right] = [1, 3];
  if (design.layout === 'ring') {
    const outside: Join = [
      [0, left],
      [1, right],
    ];
    group.joinedEdges.push(...bothWays(outside));
  }
  if (design.layout.startsWith('alone')) {
    group.tiles.length = 1;
    const itself: Join = [
      [0, left],
      [0, right],
    ];
    group.joinedEdges = design.layout === 'alone' ? [] : bothWays(itself);
  }
  return JSON.stringify(saved);
}

const scenario: Scenario = async (session) => {
  const designs = [];
  for (const design of CASES) {
    const input = await build(session, design);
    const { name, about, layout } = design;
    designs.push({ name, about, layout, input, ...(await traceDesign(session, input)) });
  }
  return designs;
};

export default scenario;
