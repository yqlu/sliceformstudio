import { corpusText, type DesignName, forEachParallel, type LegacyApp, type Session } from '../harness.ts';
import type { Scenario } from '../scenario.ts';

type Point = readonly [x: number, y: number];
export type EdgeAt = readonly [group: number, tile: number, edge: number];

/**
 * What the user does, as plain data. A group is its position in the list of groups before the action, a tile
 * is its position in the group, and edges and vertices are positions in the tile. Mouse positions are pixels
 * from the top left of the drawing, before the canvas transform.
 */
export type Action =
  /** Text typed into the tile editor's two fields. */
  | { readonly kind: 'addDefinition'; readonly lengths: string; readonly angles: string }
  /** The parameters are what the two sliders in the pattern editor are set to. */
  | {
      readonly kind: 'setMotif';
      readonly polygonID: number;
      readonly motif: string;
      readonly params?: readonly [number, number];
    }
  | { readonly kind: 'copyDefinition' | 'deleteDefinition'; readonly polygonID: number }
  /** Drag a tile out of the palette by its centre and drop it with the mouse here. */
  | { readonly kind: 'place'; readonly polygonID: number; readonly drop: Point }
  /** Drag a group by its first tile, this far on the screen. */
  | { readonly kind: 'moveGroup'; readonly group: number; readonly by: Point }
  /** Drag a vertex along these mouse positions. */
  | { readonly kind: 'rotateGroup'; readonly vertex: EdgeAt; readonly path: readonly Point[] }
  /** Clicking a joined edge breaks it. Clicking two edges joins them, moving the group clicked first. */
  | { readonly kind: 'clickEdges'; readonly edges: readonly EdgeAt[] }
  /** A real click in the middle of this joined edge. See the note on which edge the app then breaks. */
  | { readonly kind: 'clickWithMouse'; readonly edge: EdgeAt }
  /** Drag the first edge, and its group with it, until the mouse is over the second. */
  | { readonly kind: 'dragEdge'; readonly from: EdgeAt; readonly onto: EdgeAt }
  | { readonly kind: 'copyGroup' | 'deleteGroup'; readonly group: number }
  | { readonly kind: 'clearCanvas' }
  | { readonly kind: 'zoom'; readonly to: 'fit' | 'original' }
  /** 'planar' is the switch above the canvas. The others are in the Beta features dialog. */
  | {
      readonly kind: 'setSwitch';
      readonly name: 'planar' | 'nonPlanarBeta' | 'inferBeta' | 'croppingBeta';
      readonly on: boolean;
    }
  /** Open strip view, look, and go back to the tiles. */
  | { readonly kind: 'trace'; readonly cutTemplate?: boolean }
  /** Save, and open the saved file in a new window. */
  | { readonly kind: 'saveAndOpen' };

/** Added to the recordings, so they can be read without this file. */
export const NOTES = {
  indexes:
    'A group is its position in the list of groups before the action. Tiles are positions in the group. Edges and vertices are [group, tile, index]. In "joins" they are [tile, edge].',
  mouse:
    'Pixels from the top left of the drawing. canvas point = (mouse - [e, f]) / a, with canvasTransform.',
  transforms:
    'Matrices are [a, b, c, d, e, f], as in SVG. canvas point = group transform * tile transform * tile point.',
  clickEdges:
    'One edge breaks a join. Two edges join them, and the group of the first edge moves to the second.',
  clickWithMouse:
    'clickEdges calls the click handler with the edge it names. A mouse click ends up in the same handler, but both edges of a join are highlighted together and the app takes the first highlighted one on the page. "actedOn" is the edge it took: the one of the tile that comes first in the group, whichever side the mouse was on.',
  start:
    'A design in tests/corpus, a name in "files", which holds whole .slfm files, or "empty canvas", which has no tiles and an empty palette.',
  groups: 'The groups after the action. A design in tests/corpus starts with those in recordings/designs.',
  changed: 'false means that the groups are exactly as they were before the action.',
  place:
    'from.mouse is where the drag starts and from.centre is where the centre of the tile is then. The tile keeps that distance from the mouse.',
  moveGroup: 'by is in the same pixels as mouse positions.',
  rotateGroup:
    'from is where the drag starts, and centre is the point on the canvas that the group turns about.',
  copyGroup:
    'copySizeOnScreen is the width and height that the browser reports for the group, in px on the screen. The copy is shifted by a quarter of it in canvas units (0.2 + 0.1 * Math.random(), which is fixed at 0.5).',
  strips: 'As in recordings/designs, one list per group. null means that strip view did not open.',
  oneWay: 'An edge that points to another edge, which points to a third one. Such a pair is not in "joins".',
  message: 'The text of the dialog that the app opened.',
  switches:
    'Which switches are on and which toolbar buttons are visible after the action, and the error in the Beta features dialog, which is cleared every time the dialog is opened.',
  threw: 'The click ended in this error.',
  console: 'How many messages the app wrote to the console.',
} as const;

const PAGE_TOOLS = `
window.groupTools = (() => {
  const { list, round, affine } = recorder;
  const edgeNode = (at) => polylist[at[0]].tiles[at[1]].edges[at[2]].this;
  const toMouse = (node, x, y) => {
    const m = node.getScreenCTM();
    const origin = assembleSvg.node().getScreenCTM();
    return [m.a * x + m.c * y + m.e - origin.e, m.b * x + m.d * y + m.f - origin.f];
  };
  const isTwoWay = (edge) => edge.joinedTo.node.__data__.joinedTo.node === edge.this;

  // recorder.group lists a join once and assumes both edges agree about it
  const group = (g) => {
    const at = new Map();
    list(g.tiles, (tile, t) => list(tile.edges, (edge, e) => at.set(edge.this, [t, e])));
    const oneWay = [];
    list(g.tiles, (tile) =>
      list(tile.edges, (edge) => {
        if (edge.joinedTo && !isTwoWay(edge)) {
          oneWay.push({
            from: at.get(edge.this),
            to: at.get(edge.joinedTo.node) || 'another group',
            planar: edge.joinedTo.isPlanar,
          });
        }
      }),
    );
    if (oneWay.length === 0) return recorder.group(g);
    const joins = [];
    list(recorder.joins(g), (join) => {
      if (isTwoWay(g.tiles[join.a[0]].edges[join.a[1]])) joins.push(join);
    });
    return { ...recorder.group(g), joins, oneWay };
  };

  const isMoving = () => {
    const nodes = document.querySelectorAll('#assembleSvg *, #assembleSvgToolbar');
    for (let i = 0; i < nodes.length; i++) if (nodes[i].__transition__) return true;
    return false;
  };
  const isJoining = () => pending !== null && pending.group.joinedEdges === pending.before;
  let pending = null;
  let actedOn = null;

  return {
    edgeNode,
    toMouse,
    groups: () => list(polylist, group),
    isIdle: () => !isMoving() && !isJoining() && $('.modal-backdrop, .modal.in').length === 0,
    /** Returns the error if the app fails, as some breaks do. */
    clickEdges: (nodes) => {
      for (const node of nodes) {
        const target = node.parentNode.parentNode.__data__;
        const before = { group: target, before: target.joinedEdges };
        const groupCount = polylist.length;
        try {
          // as the end of a click on an edge does
          selection.clear('group');
          edgeClick(node);
        } catch (error) {
          return String(error);
        }
        // the edges are linked by a timer, which then replaces the list of joined edges
        pending = polylist.length < groupCount ? before : null;
      }
      return null;
    },
    watchJoin: (node) => {
      const target = node.parentNode.parentNode.__data__;
      pending = { group: target, before: target.joinedEdges };
    },
    stopWaiting: () => { pending = null; },
    /** Notes which edge the next click is about. */
    watchClick: () => {
      const handler = edgeClick;
      actedOn = null;
      edgeClick = (node) => {
        edgeClick = handler;
        const tile = node.parentNode.__data__;
        const g = _.findIndex(polylist, (group) => _.contains(group.tiles, tile));
        actedOn = [g, _.indexOf(polylist[g].tiles, tile), _.indexOf(tile.edges, node.__data__)];
        return handler(node);
      };
    },
    actedOn: () => actedOn,
    selectGroup: (node) => {
      selection.clear();
      selection.set(node, { type: 'group' });
    },
    paletteGroup: (polygonID) => {
      const nodes = assemblePaletteContainer.selectAll('g.group')[0];
      for (let i = 0; i < nodes.length; i++) if (nodes[i].__data__.tiles[0].polygonID === polygonID) return nodes[i];
      throw new Error('There is no palette tile ' + polygonID);
    },
    palette: () =>
      list(assembleSVGDrawer.palettePolygons, (p) => ({
        polygonID: p.polygonID,
        motif: p.patternParams ? patternOptions[p.patternParams.index].name : null,
      })),
    lastDefinition: () => {
      const p = _.last(assembleSVGDrawer.palettePolygons);
      return {
        polygonID: p.polygonID,
        vertices: list(p.vertices, (v) => [round(v.x), round(v.y), round(v.angle)]),
        edgeLengths: list(p.edges, (e) => round(e.length)),
      };
    },
    canvasTransform: () => affine(assembleCanvas.datum().transform),
    switches: () => {
      const names = { planar: '#autoSnap', nonPlanarBeta: '#nonPlanarSwitch', inferBeta: '#patternInferSwitch', croppingBeta: '#patternCroppingSwitch' };
      const boxes = { planar: '#planarContainer', inferBeta: '#inferContainer', croppingBeta: '#cropContainer' };
      const on = {};
      const visible = {};
      Object.keys(names).forEach((name) => { on[name] = $(names[name]).bootstrapSwitch('state'); });
      Object.keys(boxes).forEach((name) => { visible[name] = !d3.select(boxes[name]).classed('betaHidden'); });
      const error = d3.select('#betaError');
      return { on, visible, error: error.style('display') === 'none' ? null : error.text().trim() };
    },
    boundingBox: (node) => {
      const box = node.getBoundingClientRect();
      return [round(box.width), round(box.height)];
    },
  };
})();`;

const SWITCH_IDS = {
  planar: '#autoSnap',
  nonPlanarBeta: '#nonPlanarSwitch',
  inferBeta: '#patternInferSwitch',
  croppingBeta: '#patternCroppingSwitch',
} as const;

interface Traced {
  readonly groups: unknown;
  readonly longestStrip: unknown;
  readonly shortestSegment: unknown;
  readonly cutTemplate: unknown;
}

/** The groups on the canvas. A join is [tile, edge], [tile, edge]. */
export type Groups = readonly {
  readonly transform: readonly number[];
  readonly tiles: readonly { readonly polygonID: number; readonly transform: readonly number[] }[];
  readonly joins: readonly { readonly a: Point; readonly b: Point; readonly planar: boolean }[];
}[];

/**
 * LegacyApp.save waits for the download, which Chromium sometimes never starts after real mouse events.
 * This takes the same text from the blob that the app offers for download.
 */
export function saveAfterDragging(app: LegacyApp): Promise<string> {
  return app.page.evaluate<string>(`(() => {
    const create = URL.createObjectURL;
    let file;
    URL.createObjectURL = (blob) => { file = blob; return create.call(URL, blob); };
    // Dragging leaves the time of day in the saved groups. It means nothing, but differs in every run.
    for (const group of polylist) if (group.startTime) group.startTime = 0;
    try { saveToFileWithTitle('recording.slfm'); } finally { URL.createObjectURL = create; }
    return file.text();
  })()`);
}

/** Drives one window of the legacy app through a list of actions. */
export class GroupEditor {
  private readonly session: Session;
  app: LegacyApp;

  private constructor(session: Session, app: LegacyApp) {
    this.session = session;
    this.app = app;
  }

  /** `slfm` is null for the New dialog's empty canvas. */
  static async open(session: Session, slfm: string | null): Promise<GroupEditor> {
    const editor = new GroupEditor(session, await session.open());
    await editor.load(slfm);
    return editor;
  }

  private async load(slfm: string | null): Promise<void> {
    if (slfm === null) await this.app.run('$("#customTile").click();');
    else await this.app.load(slfm);
    await this.app.page.addScriptTag({ content: PAGE_TOOLS });
    await this.settle();
  }

  async close(): Promise<void> {
    await this.app.close();
  }

  groups(): Promise<Groups> {
    return this.app.read('groupTools.groups()');
  }

  /** Waits for the app's own timers, transitions and dialogs. */
  private async settle(): Promise<void> {
    await this.app.page.waitForFunction('groupTools.isIdle()');
  }

  private async closeDialog(): Promise<string | undefined> {
    if ((await this.app.page.locator('.bootbox').count()) === 0) return undefined;
    const text = await this.app.read<string>('$(".bootbox-body").text()');
    await this.app.page.locator('.bootbox .btn-primary').click();
    await this.app.page.waitForFunction('$(".bootbox").length === 0');
    await this.app.run('groupTools.stopWaiting();');
    return text;
  }

  /** `target` is an expression for the node that must be under the mouse, or around what is. */
  private async drag(
    target: string,
    from: Point,
    path: readonly Point[],
    onceGrabbed?: () => Promise<void>,
  ): Promise<void> {
    const { mouse } = this.app.page;
    const [left, top] = await this.drawingOrigin();
    const isUnderMouse = await this.app.read<boolean>(
      `(${target}).contains(document.elementFromPoint(${left + from[0]}, ${top + from[1]}))`,
    );
    if (!isUnderMouse) throw new Error(`Something else is at ${from}, or it is out of sight`);
    await mouse.move(left + from[0], top + from[1]);
    await mouse.down();
    await onceGrabbed?.();
    for (const [x, y] of path) await mouse.move(left + x, top + y);
    // anything shorter than config.clickThreshold counts as a click
    await this.app.page.waitForTimeout(320);
    await mouse.up();
  }

  /** Where the drawing starts on the page, which mouse positions are relative to. */
  private drawingOrigin(): Promise<Point> {
    return this.app.read('(() => { const m = assembleSvg.node().getScreenCTM(); return [m.e, m.f]; })()');
  }

  private middleOf(edge: EdgeAt): Promise<Point> {
    return this.wholePixels(
      `(() => { const node = groupTools.edgeNode(${JSON.stringify(edge)}); const [x, y] = num.edgeCenter(node.__data__.ends); return groupTools.toMouse(node.parentNode, x, y); })()`,
    );
  }

  private async wholePixels(expression: string): Promise<Point> {
    const [x, y] = await this.app.read<Point>(expression);
    return [Math.round(x), Math.round(y)];
  }

  async perform(action: Action): Promise<Step> {
    const before = JSON.stringify(await this.groups());
    const appBefore = this.app;
    const consoleBefore = { ...appBefore.console };
    const messagesBefore = appBefore.messages.length;
    const extra = await this.act(action);
    const message = await this.closeDialog();
    await this.settle();
    const groups = await this.groups();
    const { console } = appBefore;
    const reports = {
      warning: console.warning - consoleBefore.warning,
      error: console.error - consoleBefore.error,
      assert: console.assert - consoleBefore.assert,
    };
    // the first line of each, because the rest is a stack trace
    const errors = appBefore.messages
      .slice(messagesBefore)
      .filter((text) => text.startsWith('uncaught: ') || text.startsWith('error: '))
      .map((text) => text.split('\n')[0]);
    return {
      action,
      ...(message === undefined ? {} : { message }),
      ...(errors.length === 0 ? {} : { errors }),
      ...(reports.warning + reports.error + reports.assert === 0 ? {} : { console: reports }),
      ...extra,
      ...(JSON.stringify(groups) === before ? { changed: false } : { groups }),
    };
  }

  /** Returns what to record besides the groups. */
  private async act(action: Action): Promise<object> {
    const { app } = this;
    switch (action.kind) {
      case 'addDefinition':
        await app.run('$("#sidelengths").val(args.lengths); $("#interiorAngles").val(args.angles);', action);
        await app.run('addToLineupManualClick();');
        return { added: await app.read('groupTools.lastDefinition()') };
      case 'setMotif':
        await app.run(
          `const node = groupTools.paletteGroup(args.polygonID);
           editSpecificPattern(node.__data__.tiles)();
           patternSelectize.setValue(String(_.findIndex(patternOptions, (o) => o.name === args.motif)));
           if (args.params) { patternSlider1.setValue(args.params[0]); patternSlider2.setValue(args.params[1]); }`,
          action,
        );
        await app.page.waitForFunction('$("#patternModal").hasClass("in")');
        await app.page.locator('#confirmPattern').click();
        return { palette: await app.read('groupTools.palette()') };
      case 'copyDefinition':
      case 'deleteDefinition':
        await app.run(
          `groupTools.selectGroup(groupTools.paletteGroup(args.polygonID)); ${action.kind === 'copyDefinition' ? 'copyHandler' : 'deleteHandler'}();`,
          action,
        );
        return { palette: await app.read('groupTools.palette()') };
      case 'place': {
        const group = `groupTools.paletteGroup(${action.polygonID})`;
        const at = `groupTools.toMouse(${group}, 0, 0)`;
        const paletteCentre = await app.read<Point>(at);
        const grab = await this.wholePixels(at);
        await this.drag(group, grab, [[(grab[0] + action.drop[0]) >> 1, action.drop[1]], action.drop]);
        return {
          from: { mouse: grab, centre: paletteCentre },
          canvasTransform: await app.read('groupTools.canvasTransform()'),
        };
      }
      case 'moveGroup': {
        const grab = await this.wholePixels(
          `groupTools.toMouse(polylist[${action.group}].tiles[0].this, 0, 0)`,
        );
        const [x, y] = grab;
        const [dx, dy] = action.by;
        await this.drag(`polylist[${action.group}].this`, grab, [
          [x + dx, y],
          [x + dx, y + dy],
        ]);
        return { canvasTransform: await app.read('groupTools.canvasTransform()') };
      }
      case 'rotateGroup': {
        const [g, t, v] = action.vertex;
        const from = await this.wholePixels(
          `(() => { const tile = polylist[${g}].tiles[${t}]; return groupTools.toMouse(tile.this, tile.vertices[${v}].x, tile.vertices[${v}].y); })()`,
        );
        // the group is recentred for as long as the drag lasts, so its origin is the point it turns about
        let centre: Point | undefined;
        await this.drag(
          `polylist[${g}].tiles[${t}].this.querySelectorAll(".vertex")[${v}]`,
          from,
          action.path,
          async () => {
            centre = await app.read(`recorder.point(num.getTranslation(polylist[${g}].transform))`);
          },
        );
        return {
          from,
          centre,
          canvasTransform: await app.read('groupTools.canvasTransform()'),
        };
      }
      case 'clickEdges': {
        const nodes = action.edges.map((edge) => `groupTools.edgeNode(${JSON.stringify(edge)})`);
        const threw = await app.read<string | null>(`groupTools.clickEdges([${nodes.join(', ')}])`);
        return threw === null ? {} : { threw };
      }
      case 'clickWithMouse': {
        const [x, y] = await this.middleOf(action.edge);
        const [left, top] = await this.drawingOrigin();
        await app.run('groupTools.watchClick();');
        await app.page.mouse.click(left + x, top + y);
        const actedOn = await app.read('groupTools.actedOn()');
        if (actedOn === null) throw new Error(`No edge was clicked at ${x}, ${y}`);
        return { mouse: [x, y], actedOn };
      }
      case 'dragEdge': {
        const from = await this.middleOf(action.from);
        const onto = await this.middleOf(action.onto);
        await app.run(`groupTools.watchJoin(groupTools.edgeNode(${JSON.stringify(action.onto)}));`);
        await this.drag(`groupTools.edgeNode(${JSON.stringify(action.from)}).__data__.handle`, from, [
          [(from[0] + onto[0]) >> 1, (from[1] + onto[1]) >> 1],
          onto,
        ]);
        return {};
      }
      case 'copyGroup':
        await app.run(`groupTools.selectGroup(polylist[${action.group}].this); copyHandler();`);
        return {
          copySizeOnScreen: await app.read('groupTools.boundingBox(polylist[polylist.length - 1].this)'),
          selected: await app.read('_.indexOf(polylist, selection.get().groupNode.__data__)'),
        };
      case 'deleteGroup':
        await app.run(`groupTools.selectGroup(polylist[${action.group}].this); deleteHandler();`);
        return {};
      case 'clearCanvas':
        await app.run('clearHandler();');
        return {};
      case 'zoom':
        await app.page
          .locator(
            action.to === 'fit'
              ? '#assembleSvgToolbar #traceZoomToFit'
              : '#assembleSvgToolbar #traceOrigZoom',
          )
          .click();
        return { canvasTransform: await app.read('groupTools.canvasTransform()') };
      case 'setSwitch': {
        const inDialog = action.name !== 'planar';
        if (inDialog) await app.page.locator('#betaFeaturesBtn').click();
        await app.run(`$("${SWITCH_IDS[action.name]}").bootstrapSwitch("state", args);`, action.on);
        const switches = await app.read('groupTools.switches()');
        if (inDialog) await app.page.locator('#betaFeaturesModal .modal-footer button').click();
        return { switches };
      }
      case 'trace': {
        await app.openStripView();
        if (!(await app.read<boolean>('stripView.classed("active")'))) return { strips: null };
        const traced = await app.read<Traced>('recorder.traced()');
        await app.openTileView();
        return {
          strips: traced.groups,
          longestStrip: traced.longestStrip,
          shortestSegment: traced.shortestSegment,
          ...(action.cutTemplate ? { cutTemplate: traced.cutTemplate } : {}),
        };
      }
      case 'saveAndOpen': {
        const slfm = await saveAfterDragging(app);
        await app.close();
        this.app = await this.session.open();
        await this.load(slfm);
        return { slfm, switches: await this.app.read('groupTools.switches()') };
      }
    }
  }
}

export interface Case {
  readonly name: string;
  readonly about: string;
  readonly start: string;
  readonly actions: readonly Action[];
}

/** Only what this file reads back. The rest goes straight into the recording. */
interface Step {
  readonly action: Action;
  readonly slfm?: string;
  readonly [detail: string]: unknown;
}

interface CaseResult {
  readonly name: string;
  readonly steps: readonly Step[];
  readonly [detail: string]: unknown;
}

/** .slfm files made during a scenario, by name. */
export type Files = Record<string, string>;

async function openStart(session: Session, start: string, files: Files): Promise<GroupEditor> {
  if (start === 'empty canvas') return GroupEditor.open(session, null);
  return GroupEditor.open(session, files[start] ?? corpusText(start as DesignName));
}

/** Runs one case in a new window. The result says everything needed to repeat it elsewhere. */
async function runCase(session: Session, files: Files, spec: Case): Promise<CaseResult> {
  const editor = await openStart(session, spec.start, files);
  try {
    const canvasTransform = await editor.app.read('groupTools.canvasTransform()');
    const groups = spec.start in files ? { groups: await editor.groups() } : {};
    const steps: Step[] = [];
    for (const action of spec.actions) steps.push(await editor.perform(action));
    return { name: spec.name, about: spec.about, start: spec.start, canvasTransform, ...groups, steps };
  } catch (error) {
    throw new Error(`${spec.name}: ${editor.app.messages.join('\n')}`, { cause: error });
  } finally {
    await editor.close();
  }
}

/** Runs a few cases at a time and returns the results in the order given. */
export async function runCases(session: Session, files: Files, cases: readonly Case[]): Promise<object[]> {
  const results: object[] = [];
  await forEachParallel([...cases.entries()], 5, async ([index, spec]) => {
    results[index] = await runCase(session, files, spec);
  });
  return results;
}

/** Runs a case that ends in saveAndOpen, and keeps the saved file under the case's name for others to start from. */
export async function makeFile(session: Session, files: Files, spec: Case): Promise<object> {
  const result = await runCase(session, files, spec);
  const last = result.steps.at(-1);
  if (!last?.slfm) throw new Error(`${spec.name} does not end by saving`);
  files[spec.name] = last.slfm;
  const { slfm: _, ...step } = last;
  return { ...result, steps: [...result.steps.slice(0, -1), { ...step, savedAs: spec.name }] };
}

/** Clears a design and drags tiles with motifs out of its palette, each into its own group. */
export const PIECES: Case = {
  name: 'pieces',
  about: 'Seven tiles with motifs, each in its own group: a hexagon, four squares and two triangles.',
  start: 'starter/6434',
  actions: [
    { kind: 'clearCanvas' },
    { kind: 'place', polygonID: 3, drop: [300, 120] },
    { kind: 'place', polygonID: 2, drop: [450, 70] },
    { kind: 'place', polygonID: 2, drop: [560, 70] },
    { kind: 'place', polygonID: 2, drop: [450, 170] },
    { kind: 'place', polygonID: 2, drop: [560, 170] },
    { kind: 'place', polygonID: 1, drop: [680, 70] },
    { kind: 'place', polygonID: 1, drop: [680, 170] },
    { kind: 'saveAndOpen' },
  ],
};

/** polygonID 1 to 5 have sides of 50, 50.5, 50.95, 51 and 51.5 px. */
const UNEQUAL_SQUARES: Case = {
  name: 'unequal squares',
  about:
    'Squares typed into the tile editor with slightly different sides: 3 of 50 px, 3 of 50.5, then one each.',
  start: 'empty canvas',
  actions: [
    { kind: 'addDefinition', lengths: '[1,1,1,1]', angles: '' },
    { kind: 'addDefinition', lengths: '[1.01,1.01,1.01,1.01]', angles: '' },
    { kind: 'addDefinition', lengths: '[1.019,1.019,1.019,1.019]', angles: '[90,90,90,90]' },
    { kind: 'addDefinition', lengths: '[1.02,1.02,1.02,1.02]', angles: '' },
    { kind: 'addDefinition', lengths: '[1.03,1.03,1.03,1.03]', angles: '' },
    { kind: 'place', polygonID: 1, drop: [300, 60] },
    { kind: 'place', polygonID: 1, drop: [400, 60] },
    { kind: 'place', polygonID: 1, drop: [500, 60] },
    { kind: 'place', polygonID: 2, drop: [300, 160] },
    { kind: 'place', polygonID: 2, drop: [400, 160] },
    { kind: 'place', polygonID: 2, drop: [500, 160] },
    { kind: 'place', polygonID: 3, drop: [600, 60] },
    { kind: 'place', polygonID: 4, drop: [600, 160] },
    { kind: 'place', polygonID: 5, drop: [600, 260] },
    { kind: 'saveAndOpen' },
  ],
};

/** Three of the first rhombus leave a gap of 1.57 px around a point, three of the second 0.79 px. */
export const GAPPED_RHOMBI: Case = {
  name: 'gapped rhombi',
  about:
    'Three rhombi with corners of 119.4 degrees, then three of 119.7. Neither fits three times around a point.',
  start: 'empty canvas',
  actions: [
    { kind: 'addDefinition', lengths: '', angles: '[119.4,60.6,119.4,60.6]' },
    { kind: 'addDefinition', lengths: '', angles: '[119.7,60.3,119.7,60.3]' },
    { kind: 'place', polygonID: 1, drop: [300, 80] },
    { kind: 'place', polygonID: 1, drop: [450, 80] },
    { kind: 'place', polygonID: 1, drop: [600, 80] },
    { kind: 'place', polygonID: 2, drop: [300, 200] },
    { kind: 'place', polygonID: 2, drop: [450, 200] },
    { kind: 'place', polygonID: 2, drop: [600, 200] },
    { kind: 'saveAndOpen' },
  ],
};

const join = (first: EdgeAt, second: EdgeAt): Action => ({ kind: 'clickEdges', edges: [first, second] });

const CASES: readonly Case[] = [
  {
    name: 'tile onto tile',
    about: 'The square is clicked first, so it turns and moves to the hexagon.',
    start: 'pieces',
    actions: [join([1, 0, 1], [0, 0, 4]), { kind: 'trace' }],
  },
  {
    name: 'tile onto tile, other way round',
    about:
      'The same two edges in the other order. The hexagon moves, and its group disappears from the list.',
    start: 'pieces',
    actions: [join([0, 0, 4], [1, 0, 1]), { kind: 'trace' }],
  },
  {
    name: 'tile onto group, group onto tile',
    about: 'Groups 2 and up shift down in the list when a group before them is joined away.',
    start: 'pieces',
    actions: [join([1, 0, 1], [0, 0, 4]), join([1, 0, 1], [0, 1, 3]), join([0, 0, 1], [2, 0, 2])],
  },
  {
    name: 'last tile of a ring',
    about: 'Two squares on a hexagon, then a triangle between them. One join is clicked and two are made.',
    start: 'pieces',
    actions: [
      join([1, 0, 1], [0, 0, 4]),
      join([1, 0, 1], [0, 0, 5]),
      join([3, 0, 0], [0, 1, 0]),
      { kind: 'trace' },
    ],
  },
  {
    name: 'row onto row',
    about: 'Two rows of two squares. The first row moves, and both pairs of edges are joined.',
    start: 'pieces',
    actions: [
      join([2, 0, 1], [1, 0, 3]),
      join([3, 0, 1], [2, 0, 3]),
      join([1, 0, 0], [2, 0, 2]),
      { kind: 'trace' },
    ],
  },
  {
    name: 'row onto row, other way round',
    about: 'The same with the second row moving, so the tiles end up in another order.',
    start: 'pieces',
    actions: [
      join([2, 0, 1], [1, 0, 3]),
      join([3, 0, 1], [2, 0, 3]),
      join([2, 0, 2], [1, 0, 0]),
      { kind: 'trace' },
    ],
  },
  {
    name: 'tile into a corner',
    about: 'Three squares in an L, then a fourth clicked into the corner.',
    start: 'pieces',
    actions: [join([2, 0, 1], [1, 0, 3]), join([2, 0, 2], [1, 0, 0]), join([2, 0, 1], [1, 2, 3])],
  },
  {
    name: 'already connected',
    about: 'Two edges of one tile, then free edges of two tiles in one group. Both are refused.',
    start: 'pieces',
    actions: [join([0, 0, 0], [0, 0, 3]), join([1, 0, 1], [0, 0, 4]), join([0, 0, 1], [0, 1, 3])],
  },
  {
    name: 'one edge twice',
    about: 'Clicking the selected edge again only deselects it, so the next click selects.',
    start: 'pieces',
    actions: [join([1, 0, 1], [1, 0, 1]), join([1, 0, 1], [0, 0, 4])],
  },
  {
    name: 'onto a joined edge',
    about: 'The second edge clicked is already joined. The groups merge and the tiles overlap.',
    start: 'pieces',
    actions: [join([2, 0, 1], [1, 0, 3]), join([2, 0, 1], [1, 0, 3]), { kind: 'saveAndOpen' }],
  },
  {
    name: 'dragging an edge onto another',
    about: 'Works like clicking both edges. The group is dragged there first, which the join then overrides.',
    start: 'pieces',
    actions: [{ kind: 'dragEdge', from: [5, 0, 1], onto: [2, 0, 3] }],
  },
  {
    name: 'turning a tile and joining it',
    about: 'A vertex follows the direction of the mouse from the centre of the group.',
    start: 'pieces',
    actions: [
      {
        kind: 'rotateGroup',
        vertex: [1, 0, 3],
        path: [
          [500, 60],
          [510, 100],
          [470, 140],
        ],
      },
      join([1, 0, 1], [0, 0, 4]),
    ],
  },
  {
    name: 'turning a group',
    about:
      'The centre is that of the box around all vertices, along the axes of the group. After the first turn those are not the axes of the canvas.',
    start: 'pieces',
    actions: [
      join([1, 0, 1], [0, 0, 4]),
      join([1, 0, 1], [0, 1, 3]),
      {
        kind: 'rotateGroup',
        vertex: [0, 0, 1],
        path: [
          [250, 200],
          [210, 260],
        ],
      },
      {
        kind: 'rotateGroup',
        vertex: [0, 2, 0],
        path: [
          [500, 100],
          [500, 300],
          [300, 330],
        ],
      },
      join([1, 0, 1], [0, 0, 0]),
      join([0, 0, 1], [1, 0, 1]),
    ],
  },
  {
    name: 'placing at other zoom levels',
    about: 'A dropped tile keeps the place it had on the screen, and always has the same size on the canvas.',
    start: 'pieces',
    actions: [
      { kind: 'zoom', to: 'fit' },
      { kind: 'place', polygonID: 1, drop: [400, 400] },
      { kind: 'zoom', to: 'original' },
      { kind: 'place', polygonID: 3, drop: [333, 444] },
      { kind: 'moveGroup', group: 8, by: [70, -45] },
    ],
  },
  {
    name: 'placing from a shrunken palette',
    about:
      'A palette wider than 250 px is drawn smaller, but the placed tile has its normal size. The second tile is stored turned in the palette, and keeps that as its own transform.',
    start: 'starter/18filler',
    actions: [
      { kind: 'clearCanvas' },
      { kind: 'place', polygonID: 4, drop: [600, 200] },
      { kind: 'place', polygonID: 5, drop: [500, 400] },
    ],
  },
  {
    name: 'two groups',
    about:
      'Strips are numbered from 0 in each group. Moving, turning and zooming change neither the strips nor the cutting template.',
    start: 'pieces',
    actions: [
      join([1, 0, 1], [0, 0, 4]),
      join([1, 0, 1], [0, 0, 5]),
      join([3, 0, 0], [0, 1, 0]),
      join([2, 0, 1], [1, 0, 3]),
      join([2, 0, 2], [1, 1, 0]),
      { kind: 'trace', cutTemplate: true },
      { kind: 'moveGroup', group: 1, by: [40, 90] },
      {
        kind: 'rotateGroup',
        vertex: [0, 0, 2],
        path: [
          [200, 60],
          [320, 40],
        ],
      },
      { kind: 'zoom', to: 'fit' },
      { kind: 'trace', cutTemplate: true },
      { kind: 'saveAndOpen' },
    ],
  },
  {
    name: 'lengths 0.5 px apart',
    about: 'Allowed, because the limit is 1 px. The middles of the edges meet.',
    start: 'unequal squares',
    actions: [join([3, 0, 1], [0, 0, 3])],
  },
  {
    name: 'lengths 0.5 px apart, other way round',
    about: 'The same with the 50 px square moving.',
    start: 'unequal squares',
    actions: [join([0, 0, 3], [3, 0, 1])],
  },
  {
    name: 'lengths 0.95 px apart',
    about: 'Still allowed.',
    start: 'unequal squares',
    actions: [join([6, 0, 1], [0, 0, 3])],
  },
  {
    name: 'lengths 1 px or more apart',
    about: 'Refused at exactly 1 px, and at 1.5 px. 51 and 50.5 px still fit together.',
    start: 'unequal squares',
    actions: [
      join([7, 0, 1], [0, 0, 3]),
      join([0, 0, 3], [7, 0, 1]),
      join([8, 0, 1], [0, 0, 3]),
      join([7, 0, 1], [3, 0, 3]),
    ],
  },
  {
    name: 'rows that drift apart',
    about:
      'Three squares of 50 px in a row onto three of 50.5 px, clicking the pair at one end. The next pair is off by up to 0.75 px and is joined, the last by up to 1.25 px and is not.',
    start: 'unequal squares',
    actions: [
      join([1, 0, 1], [0, 0, 3]),
      join([1, 0, 1], [0, 1, 3]),
      join([2, 0, 1], [1, 0, 3]),
      join([2, 0, 1], [1, 1, 3]),
      join([0, 0, 0], [1, 0, 2]),
      join([0, 2, 2], [0, 5, 0]),
    ],
  },
  {
    name: 'ring that misses by 1.57 px',
    about:
      'Three rhombi around a point. The last pair of edges is not joined, and joining it by hand is refused.',
    start: 'gapped rhombi',
    actions: [join([1, 0, 0], [0, 0, 1]), join([1, 0, 0], [0, 1, 1]), join([0, 0, 0], [0, 2, 1])],
  },
  {
    name: 'ring that misses by 0.79 px',
    about: 'The same with rhombi that fit better. The last pair is joined.',
    start: 'gapped rhombi',
    actions: [join([4, 0, 0], [3, 0, 1]), join([4, 0, 0], [3, 1, 1])],
  },
];

const scenario: Scenario = async (session) => {
  const files: Files = {};
  const made: object[] = [];
  for (const spec of [PIECES, UNEQUAL_SQUARES, GAPPED_RHOMBI])
    made.push(await makeFile(session, files, spec));
  const cases = await runCases(session, files, CASES);
  return { notes: NOTES, files, cases: [...made, ...cases] };
};
export default scenario;
