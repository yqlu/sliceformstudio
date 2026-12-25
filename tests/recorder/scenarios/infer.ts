import { corpusText, type LegacyApp, type Session } from '../harness.ts';
import type { Scenario } from '../scenario.ts';

type EdgeAddress = readonly [tile: number, edge: number];
interface OneStrand {
  readonly edges: readonly [start: number, end: number];
  readonly point?: readonly [number, number];
  readonly offsets: readonly [start: number, end: number];
}
type Placed = { group: number; tile: number; strands: unknown[] };

const PAGE_HELPERS = `
  const click = (node, what) => {
    if (!node) throw new Error('Nothing to click: ' + what);
    node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
  };
  const paletteIndex = (id) => {
    const index = _.findIndex(assembleSVGDrawer.palettePolygons, (t) => t.polygonID === id);
    if (index < 0) throw new Error('No tile definition ' + id);
    return index;
  };
  const paletteGroup = (id) => assemblePaletteContainer.selectAll('g.group')[0][paletteIndex(id)];
  const openEditor = (id, motif) => {
    click(assemblePaletteButtons.selectAll('a')[0][paletteIndex(id)], 'edit button');
    const index = _.findIndex(patternOptions, (o) => o.name === motif);
    if (!patternSelectize.options[index]) throw new Error(motif + ' is not offered');
    patternSelectize.setValue(String(index));
  };
  const confirm = () => {
    const button = document.querySelector('#confirmPattern');
    if (button.hasAttribute('disabled')) throw new Error('Confirm is disabled');
    click(button, 'Confirm');
  };
  window.driver = {
    paletteIndex,
    enableInfer: () => $('#patternInferSwitch').bootstrapSwitch('state', true),
    setMotif: (id, motif, param1, param2) => {
      openEditor(id, motif);
      if (param1 !== undefined) {
        patternSlider1.setValue(param1);
        patternSlider2.setValue(param2);
      }
      confirm();
    },
    /** One Custom strand from edge to edge, through a control point in tile coordinates if there is one. */
    setCustom: (id, { edges, point, offsets }) => {
      openEditor(id, 'Custom');
      startOffset.setValue(offsets[0]);
      endOffset.setValue(offsets[1]);
      degreesOfFreedom.setValue(point ? 1 : 0);
      $('#manualEdges').val(JSON.stringify([edges]));
      $(':radio[value=manual]').prop('checked', true).change();
      if (point) patternEditSVGDrawer.getTile().customTemplate[0].points[0].transform = num.translate(point);
      patternUpdate();
      confirm();
    },
    copyDefinition: (id) => {
      selection.clear();
      selection.set(paletteGroup(id), { type: 'group' });
      copyHandler();
      selection.clear();
    },
    /** Puts a new copy on the canvas, then clicks one of its edges and an edge of the first group. */
    addJoined: (id, tile, edge) => {
      const added = paletteGroup(id);
      enterCanvas(added);
      edgeClick(added.__data__.tiles[0].edges[0].this);
      edgeClick(polylist[0].tiles[tile].edges[edge].this);
    },
    infer: () => click(document.querySelector('#infer'), 'Infer'),
    /** The strands of every canvas tile whose motif is Infer. */
    placed: () => {
      const out = [];
      recorder.list(polylist, (g, group) => recorder.list(g.tiles, (t, tile) => {
        if (t.infer) out.push({ group, tile, strands: recorder.list(t.patterns, recorder.strand) });
      }));
      return out;
    },
    inferButtonShown: () => !inferButton.classed('hidden'),
  };
`;

class Driver {
  readonly app: LegacyApp;
  private heard = 0;

  constructor(app: LegacyApp) {
    this.app = app;
  }

  static async open(session: Session, text: string): Promise<Driver> {
    const app = await session.open();
    await app.run(PAGE_HELPERS);
    await app.load(text);
    return new Driver(app);
  }

  call(method: string, ...args: readonly unknown[]): Promise<void> {
    return this.app.run(`driver.${method}(...args);`, args);
  }

  /** Joins are only detected 250 ms after the clicks. */
  async addJoined(id: number, at: EdgeAddress): Promise<void> {
    const joined = 'recorder.list(polylist, recorder.joins).flat().length';
    const before = await this.app.read<number>(joined);
    await this.call('addJoined', id, ...at);
    await this.app.page.waitForFunction(`${joined} > ${before}`);
  }

  /** What the app logged since the last call, including errors nobody caught. */
  logged(): string[] {
    const fresh = this.app.messages.slice(this.heard);
    this.heard = this.app.messages.length;
    return fresh;
  }

  read(expression: string): Promise<unknown> {
    return this.app.read(expression);
  }

  definition(polygonID: number): Promise<unknown> {
    return this.app.read(
      `recorder.tileDef(assembleSVGDrawer.palettePolygons[driver.paletteIndex(${polygonID})])`,
    );
  }

  placed(): Promise<Placed[]> {
    return this.app.read('driver.placed()');
  }

  /** Presses Infer and records the strands of the inferred tiles. */
  async infer(): Promise<{ logged: string[]; placed: Placed[] }> {
    this.logged();
    await this.call('infer');
    return { placed: await this.placed(), logged: this.logged() };
  }

  async outlinesInStripView(): Promise<string> {
    await this.app.openStripView();
    return this.app.read('JSON.stringify(recorder.outlines())');
  }

  async trace(): Promise<unknown> {
    await this.app.openStripView();
    return this.app.read('recorder.traced()');
  }
}

const SQUARE = 4;
const OCTAGON = 5;
const SECOND_OCTAGON = 6;
/** In starter/848, the octagons at every other place of the 3 x 3 block. */
const SECOND_OCTAGON_TILES = [2, 5, 9, 11];
/** One octagon edge at each place on the outside where a square touches two octagons. */
const BETWEEN_TWO_OCTAGONS: readonly EdgeAddress[] = [
  [0, 1],
  [0, 5],
  [2, 2],
  [4, 0],
  [5, 1],
  [9, 0],
  [10, 3],
  [11, 0],
];
/** The second of these squares is at a corner, where it touches one octagon. */
const WITH_A_CORNER: readonly EdgeAddress[] = [
  [0, 1],
  [0, 7],
  [0, 5],
];

interface SavedDesign {
  polylist: { tiles: { polygonID: number }[] }[];
}

/** Gives some canvas tiles another definition of the same shape. */
function reassign(text: string, tiles: readonly number[], from: number, to: number): string {
  const saved = JSON.parse(text) as SavedDesign;
  for (const tile of tiles) {
    const placed = saved.polylist[0]?.tiles[tile];
    if (placed?.polygonID !== from) throw new Error(`Tile ${tile} is not a ${from}`);
    placed.polygonID = to;
  }
  return JSON.stringify(saved);
}

/** starter/848 with a second octagon definition, set to another star, and squares around the outside. */
async function twoStars(session: Session): Promise<string> {
  const driver = await Driver.open(session, corpusText('starter/848'));
  await driver.call('copyDefinition', OCTAGON);
  await driver.call('setMotif', SECOND_OCTAGON, 'Star', 60, 2);
  for (const at of BETWEEN_TWO_OCTAGONS) await driver.addJoined(SQUARE, at);
  const text = await driver.app.save();
  await driver.app.close();
  return reassign(text, SECOND_OCTAGON_TILES, OCTAGON, SECOND_OCTAGON);
}

async function withCorner(session: Session): Promise<string> {
  const driver = await Driver.open(session, corpusText('starter/848'));
  for (const at of WITH_A_CORNER) await driver.addJoined(SQUARE, at);
  const text = await driver.app.save();
  await driver.app.close();
  return text;
}

const PLAIN_SQUARE = 2;
const INFERRED_SQUARE = 3;

/** starter/squares with one Custom strand per tile, and a second definition for some tiles. */
async function oneStrandSquares(
  session: Session,
  motif: OneStrand,
  inferredTiles: readonly number[],
): Promise<string> {
  const driver = await Driver.open(session, corpusText('starter/squares'));
  await driver.call('copyDefinition', PLAIN_SQUARE);
  await driver.call('setCustom', PLAIN_SQUARE, motif);
  const text = await driver.app.save();
  await driver.app.close();
  return reassign(text, inferredTiles, PLAIN_SQUARE, INFERRED_SQUARE);
}

/** starter/squares, where some tiles get a second definition with the same star. */
async function twoSquareDefinitions(session: Session, inferredTiles: readonly number[]): Promise<string> {
  const driver = await Driver.open(session, corpusText('starter/squares'));
  await driver.call('copyDefinition', PLAIN_SQUARE);
  const text = await driver.app.save();
  await driver.app.close();
  return reassign(text, inferredTiles, PLAIN_SQUARE, INFERRED_SQUARE);
}

/** Inferred tiles that touch each other. */
async function touchingTiles(session: Session): Promise<unknown> {
  const input = await twoSquareDefinitions(session, [2, 3]);
  const driver = await Driver.open(session, input);
  await driver.call('enableInfer');
  await driver.call('setMotif', INFERRED_SQUARE, 'Infer');
  const first = {
    actions: [{ do: 'setMotif', polygonID: INFERRED_SQUARE, motif: 'Infer' }, { do: 'infer' }],
  };
  const steps = [
    { ...first, ...(await driver.infer()) },
    { actions: [{ do: 'infer' }], ...(await driver.infer()) },
    { actions: [{ do: 'trace' }], traced: await driver.trace() },
  ];
  await driver.app.close();
  return {
    about:
      'Tiles 2 and 3 are inferred and share an edge. Strands only end where a neighbour already has one, so none ever crosses that edge. Pressing Infer again changes nothing.',
    input,
    steps,
  };
}

async function journalFigure6(session: Session): Promise<unknown> {
  const input = await twoStars(session);
  const setInfer = { do: 'setMotif', polygonID: SQUARE, motif: 'Infer' };

  const first = await Driver.open(session, input);
  await first.call('enableInfer');
  await first.call('setMotif', SQUARE, 'Infer');
  const cleared = {
    actions: [setInfer],
    squareDefinition: await first.definition(SQUARE),
    placed: await first.placed(),
    inferButtonShown: await first.read('driver.inferButtonShown()'),
  };
  const inferred = { actions: [{ do: 'infer' }], ...(await first.infer()) };
  const savedText = await first.app.save();
  const traced = { actions: [{ do: 'trace' }], traced: await first.trace() };
  await first.app.close();

  const second = await Driver.open(session, savedText);
  const reloaded = {
    placed: await second.placed(),
    squareDefinition: await second.definition(SQUARE),
    switches: await second.read('recorder.switches()'),
    inferButtonShown: await second.read('driver.inferButtonShown()'),
    traced: await second.trace(),
  };
  await second.app.openTileView();
  const inferredAgain = { actions: [{ do: 'infer' }], ...(await second.infer()) };
  await second.app.close();

  const flatter = [
    { do: 'setMotif', polygonID: OCTAGON, motif: 'Star', param1: 50, param2: 2 },
    { do: 'setMotif', polygonID: SECOND_OCTAGON, motif: 'Star', param1: 40, param2: 2 },
  ];
  const third = await Driver.open(session, input);
  await third.call('enableInfer');
  await third.call('setMotif', SQUARE, 'Infer');
  await third.infer();
  await third.call('setMotif', OCTAGON, 'Star', 50, 2);
  await third.call('setMotif', SECOND_OCTAGON, 'Star', 40, 2);
  const stale = {
    about: 'Changing the neighbours leaves the inferred strands as they were.',
    actions: [setInfer, { do: 'infer' }, ...flatter, { do: 'trace' }],
    placed: await third.placed(),
    traced: await third.trace(),
  };
  const outlines = await third.outlinesInStripView();
  await third.app.openTileView();
  await third.infer();
  const cached = {
    about: 'Infer does not clear the cached trace, so strip view still shows the strips from before.',
    actions: [{ do: 'tileView' }, { do: 'infer' }, { do: 'trace' }],
    sameStripsShown: (await third.outlinesInStripView()) === outlines,
  };
  await third.app.close();

  const fourth = await Driver.open(session, input);
  await fourth.call('enableInfer');
  await fourth.call('setMotif', SQUARE, 'Infer');
  await fourth.call('setMotif', OCTAGON, 'Star', 50, 2);
  await fourth.call('setMotif', SECOND_OCTAGON, 'Star', 40, 2);
  const incomplete = {
    about:
      'Strands no longer meet in the outer squares, so inference is incomplete there and they stay empty.',
    actions: [setInfer, ...flatter, { do: 'infer' }, { do: 'trace' }],
    ...(await fourth.infer()),
    traced: await fourth.trace(),
  };
  await fourth.app.close();

  return {
    input,
    steps: [cleared, inferred, traced],
    save: { savedText, reload: reloaded, thenInfer: inferredAgain },
    changeNeighbours: { steps: [stale, cached] },
    flatterStars: incomplete,
  };
}

/** Opens a design, sets one definition to Infer, presses Infer and traces. */
async function inferOnce(
  session: Session,
  about: string,
  polygonID: number,
  input: string,
): Promise<unknown> {
  const driver = await Driver.open(session, input);
  await driver.call('enableInfer');
  await driver.call('setMotif', polygonID, 'Infer');
  const result = await driver.infer();
  const traced = await driver.trace();
  await driver.app.close();
  return {
    about,
    input,
    actions: [{ do: 'setMotif', polygonID, motif: 'Infer' }, { do: 'infer' }, { do: 'trace' }],
    ...result,
    traced,
  };
}

const scenario: Scenario = async (session) => ({
  journalFigure6: await journalFigure6(session),
  unevenEdges: await inferOnce(
    session,
    'Tile 2 sees two strand ends, tile 4 one, and tile 0 none.',
    INFERRED_SQUARE,
    await oneStrandSquares(session, { edges: [0, 3], point: [5, 5], offsets: [0, 0] }, [0, 2, 4]),
  ),
  offCentre: await inferOnce(
    session,
    'The strands meet tile 2 away from the middle of its edges. The rays copy the proportion and angle without mirroring them, so the inferred strand misses its neighbours.',
    INFERRED_SQUARE,
    await oneStrandSquares(session, { edges: [0, 3], point: [5, 5], offsets: [0.2, -0.2] }, [2]),
  ),
  perpendicular: await inferOnce(
    session,
    'Two strands meet tile 2 at right angles to its edges. Such rays are never paired, so the handler throws.',
    INFERRED_SQUARE,
    await oneStrandSquares(session, { edges: [0, 2], offsets: [0, 0] }, [2]),
  ),
  touchingTiles: await touchingTiles(session),
  oneJoinedEdge: await inferOnce(
    session,
    'Tile 14 touches one octagon. Its two rays cannot be paired and the handler throws, so tile 15 is never reached.',
    SQUARE,
    await withCorner(session),
  ),
});

export default scenario;
