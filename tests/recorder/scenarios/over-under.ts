import { corpusText, type LegacyApp, type Session } from '../harness.ts';
import type { Scenario } from '../scenario.ts';

type Point = readonly [x: number, y: number];

const PAGE_HELPERS = `
  const points = (list) => recorder.list(list, (p) => [p.x, p.y]);
  const nonPlanar = { joinedTo: { isPlanar: false } };
  window.driver = {
    /** Only the first point of a section says whether it sits on a non-planar join. */
    determine: ({ sections, closed, over, under, strict, nonPlanarSections }) => {
      const toPoints = (list) => recorder.list(list, ([x, y]) => ({ x, y, pt: {} }));
      const overPoints = toPoints(over);
      const underPoints = toPoints(under);
      const input = recorder.list(sections, toPoints);
      recorder.list(nonPlanarSections || [], (i) => { input[i][0].pt.edge = nonPlanar; });
      const result = determineOverUnder(input, closed, overPoints, underPoints, strict);
      return {
        status: result.status,
        direction: result.direction === undefined ? null : result.direction,
        overAfter: points(overPoints),
        underAfter: points(underPoints),
      };
    },
    perTile: (strands) => overUnderPerTile({
      patterns: recorder.list(strands, (sections) => ({
        sections: recorder.list(sections, (section) =>
          recorder.list(section, ([x, y]) => ({ coords: [x, y], intersect: false }))),
      })),
    }),
    alert: () => {
      const body = document.querySelector('.bootbox .bootbox-body');
      return body ? body.textContent : null;
    },
    openEditor: (id) => {
      const index = _.findIndex(assembleSVGDrawer.palettePolygons, (t) => t.polygonID === id);
      const button = assemblePaletteButtons.selectAll('a')[0][index];
      button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      $('#customPatternSelect').val(null);
    },
    editorState: () => ({
      outsideWarningShown: $('#patternOutsideWarning').css('display') !== 'none',
      overUnderWarningShown: $('#patternOverUnderWarning').css('display') !== 'none',
      confirmEnabled: !$('#confirmPattern').attr('disabled'),
      overUnderPerTile: overUnderPerTile(patternEditSVGDrawer.getTile()),
    }),
    /** Fills in a Custom motif the way dragging its handles and typing its edges would. */
    setCustom: (id, templates) => {
      driver.openEditor(id);
      patternSelectize.setValue(String(_.findIndex(patternOptions, (o) => o.name === 'Custom')));
      patternEditSVGDrawer.getTile().customTemplate = recorder.list(templates, (t) => ({
        startEdge: t.edges[0],
        endEdge: t.edges[0] + 1,
        patternDepth: 1,
        patternInterval: 1,
        startProportion: t.proportions[0],
        endProportion: t.proportions[1],
        isSymmetric: false,
        isCropped: false,
        symmetrySpec: 'noMirror',
        edgesSpec: 'manual',
        applicableEdges: [[t.edges[0], t.edges[1], false]],
        points: recorder.list(t.via, (p) => ({ transform: num.translate(p[0], p[1]) })),
      }));
      $('#customPatternSelect').val(null);
      patternUpdate();
      const button = document.querySelector('#confirmPattern');
      if (button.hasAttribute('disabled')) throw new Error('Confirm is disabled');
      button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    },
  };
`;

async function openPage(session: Session): Promise<LegacyApp> {
  const app = await session.open();
  await app.run(PAGE_HELPERS);
  return app;
}

/** Input to determineOverUnder. A section runs from one crossing to the next. */
interface UnitCase {
  readonly name: string;
  readonly sections: readonly (readonly Point[])[];
  readonly closed: boolean;
  readonly over: readonly Point[];
  readonly under: readonly Point[];
  readonly strict: boolean;
  /** Sections that start at a non-planar join, where the crossing also sits at the end of the section before. */
  readonly nonPlanarSections?: readonly number[];
}

/** Five stops on a line, so stops 0, 2 and 4 are the even ones. */
const LINE: readonly Point[] = [
  [0, 0],
  [10, 0],
  [20, 0],
  [30, 0],
  [40, 0],
];
const [P0, P1, P2, P3] = LINE as readonly [Point, Point, Point, Point, Point];
const LINE_SECTIONS = [
  [P0, P1],
  [P1, P2],
  [P2, P3],
  [P3, [40, 0]],
] as const;
/** A square loop. Its four stops are its corners. */
const LOOP_SECTIONS = [
  [
    [0, 0],
    [10, 0],
  ],
  [
    [10, 0],
    [10, 10],
  ],
  [
    [10, 10],
    [0, 10],
  ],
  [
    [0, 10],
    [0, 0],
  ],
] as const;
const ELSEWHERE: Point = [500, 500];

const line = (name: string, over: readonly Point[], under: readonly Point[], strict = true): UnitCase => ({
  name,
  sections: LINE_SECTIONS,
  closed: false,
  over,
  under,
  strict,
});

const UNIT_CASES: readonly UnitCase[] = [
  line('nothing assigned yet', [], []),
  line('nothing over yet, though an even stop is already under', [], [P2]),
  line('even stop already over', [P2], [ELSEWHERE]),
  line('even stop already under', [ELSEWHERE], [P2]),
  line('odd stop already over', [P1], [ELSEWHERE]),
  line('odd stop already under', [ELSEWHERE], [P1]),
  line('no stop in common, strict', [ELSEWHERE], [ELSEWHERE]),
  line('no stop in common, not strict', [ELSEWHERE], [ELSEWHERE], false),
  line('odd stop already over, not strict', [P1], [ELSEWHERE], false),
  line('odd stop already under, not strict', [ELSEWHERE], [P1], false),
  line('contradiction between two even stops', [P0], [P2]),
  line('contradiction at one even stop', [P2], [P2]),
  line('contradiction between an even and an odd stop, both already over', [P0, P1], [ELSEWHERE]),
  line('contradiction between an even and an odd stop, both already under', [ELSEWHERE], [P1, P2]),
  line('contradiction between two odd stops', [P1], [P3]),
  line('0.9 px away counts as the same place', [[20.9, 0.9]], [ELSEWHERE]),
  line('1 px away does not', [[21, 0]], [ELSEWHERE]),
  {
    name: 'closed loop, odd stop already over',
    sections: LOOP_SECTIONS,
    closed: true,
    over: [[10, 0]],
    under: [ELSEWHERE],
    strict: true,
  },
  {
    name: 'closed loop, contradiction between two even stops',
    sections: LOOP_SECTIONS,
    closed: true,
    over: [[0, 0]],
    under: [[10, 10]],
    strict: true,
  },
  {
    name: 'stop at a non-planar join is in two places, and either one counts',
    sections: [
      [P0, P1],
      [
        [100, 0],
        [110, 0],
      ],
      [
        [110, 0],
        [120, 0],
      ],
    ],
    closed: false,
    over: [P1],
    under: [ELSEWHERE],
    strict: true,
    nonPlanarSections: [1],
  },
];

/** Input to overUnderPerTile: strands, each a list of sections, each a list of points. */
const TILE_CASES: readonly { name: string; strands: readonly (readonly (readonly Point[])[])[] }[] = [
  { name: 'no strands', strands: [] },
  {
    name: 'two strands crossing once',
    strands: [
      [
        [
          [-10, 0],
          [0, 0],
        ],
        [
          [0, 0],
          [10, 0],
        ],
      ],
      [
        [
          [0, -10],
          [0, 0],
        ],
        [
          [0, 0],
          [0, 10],
        ],
      ],
    ],
  },
  {
    name: 'three strands through one point, so two of them must be on the same level',
    strands: [
      [
        [
          [-10, 0],
          [0, 0],
        ],
        [
          [0, 0],
          [0, 0],
        ],
        [
          [0, 0],
          [10, 0],
        ],
      ],
      [
        [
          [-5, -9],
          [0, 0],
        ],
        [
          [0, 0],
          [0, 0],
        ],
        [
          [0, 0],
          [5, 9],
        ],
      ],
      [
        [
          [5, -9],
          [0, 0],
        ],
        [
          [0, 0],
          [0, 0],
        ],
        [
          [0, 0],
          [-5, 9],
        ],
      ],
    ],
  },
  {
    name: 'two strands crossing twice, with a third stop between the crossings on one of them only',
    strands: [
      [
        [
          [-10, 0],
          [0, 0],
        ],
        [
          [0, 0],
          [20, 0],
        ],
        [
          [20, 0],
          [30, 0],
        ],
      ],
      [
        [
          [0, 10],
          [0, 0],
        ],
        [
          [0, 0],
          [10, -10],
        ],
        [
          [10, -10],
          [20, 0],
        ],
        [
          [20, 0],
          [20, 10],
        ],
      ],
    ],
  },
];

/** One strand of a square tile. Edges are 0 bottom, 1 left, 2 top, 3 right; y points down. */
export interface StrandInput {
  readonly edges: readonly [number, number];
  readonly proportions: readonly [number, number];
  readonly via: readonly Point[];
}

const LEFT_TILE = 2;
const RIGHT_TILE = 3;

/** Runs along both tiles at y = 10. */
const LEVEL: StrandInput = { edges: [1, 3], proportions: [0.7, 0.3], via: [] };
/** Climbs over LEVEL on the left, reaches the shared edge at y = -15 and comes down again on the right. */
const ARCH_LEFT: StrandInput = { edges: [0, 3], proportions: [0.3, 0.8], via: [[-10, -15]] };
const ARCH_RIGHT: StrandInput = { edges: [1, 0], proportions: [0.2, 0.7], via: [[10, -15]] };
/** Both end in the middle of the shared edge, between LEVEL and the arch. */
const THROUGH_ARCH: StrandInput = { edges: [2, 3], proportions: [0.3, 0.5], via: [[10, 0]] };
const THROUGH_LEVEL: StrandInput = { edges: [0, 3], proportions: [0.7, 0.5], via: [[10, 0]] };
/** Cuts the foot of the arch, before it reaches LEVEL. */
const ACROSS_THE_FOOT: StrandInput = { edges: [1, 0], proportions: [0.86, 0.6], via: [] };

const RIGHT_STRANDS = [LEVEL, ARCH_RIGHT];

/** Both reach the shared edge in the middle, where the right tile has a level strand only. */
const LEVEL_TO_MIDDLE: StrandInput = { edges: [1, 3], proportions: [0.5, 0.5], via: [] };
const SLOPE_TO_MIDDLE: StrandInput = { edges: [2, 3], proportions: [0.5, 0.5], via: [] };

export interface DesignCase {
  readonly name: string;
  readonly about: string;
  readonly left: readonly StrandInput[];
  readonly right: readonly StrandInput[];
}

const DESIGNS: readonly DesignCase[] = [
  {
    name: 'consistent',
    about: 'The arch crosses the level strip twice and nothing ends in between.',
    left: [LEVEL, ARCH_LEFT],
    right: RIGHT_STRANDS,
  },
  {
    name: 'evenAgainstEven',
    about:
      'Both crossings of the arch with the level strip are at even stops, and they disagree. The arch gets no direction and its crossings are not taken into account for later strips.',
    left: [LEVEL, ARCH_LEFT, ACROSS_THE_FOOT, THROUGH_ARCH],
    right: RIGHT_STRANDS,
  },
  {
    name: 'evenAgainstOdd',
    about:
      'The two crossings are an even and an odd stop of the arch, and they disagree. Only the even one is looked at, so both strips go under at the other.',
    left: [LEVEL, ARCH_LEFT, THROUGH_LEVEL],
    right: RIGHT_STRANDS,
  },
  {
    name: 'oddAgainstOdd',
    about:
      'Both crossings are odd stops of the arch, and they disagree. One that is already over is enough to decide, so both strips go under at the other.',
    left: [LEVEL, ARCH_LEFT, THROUGH_ARCH],
    right: RIGHT_STRANDS,
  },
  {
    name: 'twoStrandsMeetOne',
    about:
      'Two strands of the left tile end where one strand of the right tile starts. The level pair is joined first, and the other strand ends at the edge.',
    left: [LEVEL_TO_MIDDLE, SLOPE_TO_MIDDLE],
    right: [LEVEL_TO_MIDDLE],
  },
  {
    name: 'twoStrandsMeetOneOtherOrder',
    about:
      'The same strands, but the one without a partner is traced first and bounces into the level one. The right tile then claims the level strand a second time, and strip view fails to open.',
    left: [SLOPE_TO_MIDDLE, LEVEL_TO_MIDDLE],
    right: [LEVEL_TO_MIDDLE],
  },
];

export interface SavedDesign {
  polylist: { tiles: { polygonID: number }[]; joinedEdges: unknown[] }[];
}

const HEXAGON = 3;
/** Straight across, so all three cross in the centre. */
const THREE_DIAMETERS: readonly StrandInput[] = [
  { edges: [0, 3], proportions: [0.5, 0.5], via: [] },
  { edges: [1, 4], proportions: [0.5, 0.5], via: [] },
  { edges: [2, 5], proportions: [0.5, 0.5], via: [] },
];

/** A single hexagon cut out of starter/hexagons. */
async function buildHexagon(session: Session): Promise<string> {
  const app = await openPage(session);
  await app.load(corpusText('starter/hexagons'));
  await app.run('driver.setCustom(...args);', [HEXAGON, THREE_DIAMETERS]);
  const saved = JSON.parse(await app.save()) as SavedDesign;
  await app.close();
  const group = saved.polylist[0];
  if (!group) throw new Error('starter/hexagons changed');
  group.tiles = group.tiles.slice(0, 1);
  group.joinedEdges = [];
  return JSON.stringify(saved);
}

/** What the pattern editor says about a tile definition that the design already uses. */
async function openInEditor(session: Session, input: string, polygonID: number): Promise<object> {
  const app = await openPage(session);
  await app.load(input);
  await app.run('driver.openEditor(...args);', [polygonID]);
  const state = await app.read<object>('driver.editorState()');
  await app.close();
  return { polygonID, ...state };
}

/** Two square tiles side by side, cut out of starter/squares, each with its own Custom motif. */
export async function buildPair(session: Session, { left, right }: DesignCase): Promise<string> {
  const app = await openPage(session);
  await app.load(corpusText('starter/squares'));
  await app.run(`
    selection.set(assemblePaletteContainer.select('g.group').node(), { type: 'group' });
    copyHandler();
    selection.clear();
  `);
  await app.run('driver.setCustom(...args);', [LEFT_TILE, left]);
  await app.run('driver.setCustom(...args);', [RIGHT_TILE, right]);
  const saved = JSON.parse(await app.save()) as SavedDesign;
  await app.close();
  const group = saved.polylist[0];
  const [first, second] = group?.tiles ?? [];
  if (!group || !first || !second) throw new Error('starter/squares changed');
  second.polygonID = RIGHT_TILE;
  group.tiles = [first, second];
  // Edge 3 of the first tile lies on edge 1 of the second.
  group.joinedEdges = [
    [
      [0, 3],
      [1, 1],
    ],
    [
      [1, 1],
      [0, 3],
    ],
  ];
  return JSON.stringify(saved);
}

export async function traceDesign(session: Session, input: string): Promise<object> {
  const app = await openPage(session);
  await app.load(input);
  const placed = await app.read('recorder.placedStrands()');
  const joins = await app.read('recorder.list(polylist, recorder.joins)');
  app.messages.length = 0;
  await app.openStripView();
  const stripViewOpened = await app.read<boolean>("stripView.classed('active')");
  const result = {
    placed,
    joins,
    stripViewOpened,
    alert: await app.read('driver.alert()'),
    console: { ...app.console },
    traced: stripViewOpened ? await app.read('recorder.traced()') : null,
    outlines: stripViewOpened ? await app.read('recorder.outlines()') : null,
    failure: stripViewOpened ? null : (app.messages.at(-1)?.split('\n')[0] ?? null),
  };
  await app.close();
  return result;
}

const scenario: Scenario = async (session) => {
  const app = await openPage(session);
  const determineOverUnder = [];
  for (const input of UNIT_CASES) {
    const output = await app.read(`driver.determine(${JSON.stringify(input)})`);
    determineOverUnder.push({ ...input, output });
  }
  const overUnderPerTile = [];
  for (const { name, strands } of TILE_CASES) {
    const output = await app.read(`driver.perTile(${JSON.stringify(strands)})`);
    overUnderPerTile.push({ name, strands, output });
  }
  await app.close();

  const designs = [];
  for (const design of DESIGNS) {
    const input = await buildPair(session, design);
    const { name, about, left, right } = design;
    designs.push({
      name,
      about,
      motifs: { [LEFT_TILE]: left, [RIGHT_TILE]: right },
      input,
      editor: [await openInEditor(session, input, LEFT_TILE), await openInEditor(session, input, RIGHT_TILE)],
      ...(await traceDesign(session, input)),
    });
  }
  const hexagon = await buildHexagon(session);
  designs.push({
    name: 'threeThroughOnePoint',
    about: 'Three strands of one tile cross in its centre. The pattern editor has no objection.',
    motifs: { [HEXAGON]: THREE_DIAMETERS },
    input: hexagon,
    editor: [await openInEditor(session, hexagon, HEXAGON)],
    ...(await traceDesign(session, hexagon)),
  });
  return { determineOverUnder, overUnderPerTile, designs };
};

export default scenario;
