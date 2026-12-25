import { corpusText, type LegacyApp, type Session } from '../harness.ts';
import type { Scenario } from '../scenario.ts';
import { saveAfterDragging } from './joins.ts';

/** `index` is a vertex or an edge, and is left out for a centre. */
interface CropPoint {
  readonly kind: 'vertex' | 'edgeMidpoint' | 'center';
  readonly group: number;
  readonly tile: number;
  readonly index?: number;
}

type Action =
  | { readonly do: 'enterCropView' | 'exitCropView' | 'selectAll' | 'reset' | 'trace' | 'tileView' }
  | { readonly do: 'click'; readonly point: CropPoint }
  | { readonly do: 'cropSwitch' | 'cropFeature'; readonly on: boolean }
  /** Drags the group by its first tile, this far on the canvas. */
  | { readonly do: 'moveGroup'; readonly group: number; readonly by: readonly [x: number, y: number] }
  | { readonly do: 'deleteGroup'; readonly group: number }
  /** Saves, and opens the file in a new window. */
  | { readonly do: 'saveAndOpen' };

const PAGE_HELPERS = `
  // Copies of a tile share their vertex objects, so only the DOM knows which vertex belongs to which copy.
  const nodeOf = ({ kind, group, tile, index }) => {
    const node = polylist[group].tiles[tile].this;
    return kind === 'center' ? node : node.querySelectorAll(kind === 'vertex' ? '.vertex' : '.edge')[index];
  };
  const describe = (node) => {
    const isCenter = node.classList.contains('tile');
    const tileNode = isCenter ? node : node.parentNode;
    const group = _.indexOf(polylist, tileNode.parentNode.__data__);
    const tile = _.indexOf(polylist[group].tiles, tileNode.__data__);
    if (isCenter) return { kind: 'center', group, tile };
    const isVertex = node.classList.contains('vertex');
    const index = _.indexOf(isVertex ? tileNode.__data__.vertices : tileNode.__data__.edges, node.__data__);
    return { kind: isVertex ? 'vertex' : 'edgeMidpoint', group, tile, index };
  };
  window.driver = {
    /** The app keeps the points of a deleted group until crop view or strip view opens. */
    crop: () => {
      const all = cropData.vertices;
      const deletedAt = [];
      const left = [];
      recorder.list(all, (p) => {
        if (document.contains(p.correspondsTo)) left.push(p);
        else deletedAt.push(recorder.point([p.x, p.y]));
      });
      cropData.vertices = left;
      try {
        return { ...recorder.crop(), ...(deletedAt.length > 0 ? { onDeletedTiles: deletedAt } : {}) };
      } finally {
        cropData.vertices = all;
      }
    },
    /** Where a crop point is on screen. */
    locate: (point) => {
      const wanted = nodeOf(point);
      const circle = _.find(document.querySelectorAll('.crop-vertex'), (c) => c.__data__.correspondsTo === wanted);
      const box = circle.getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    },
    /** Points of neighbouring tiles lie on top of each other, and the click goes to the top one. */
    hit: ({ x, y }) => {
      const circle = document.elementFromPoint(x, y);
      if (!circle || !circle.classList.contains('crop-vertex')) throw new Error('No crop point at ' + x + ',' + y);
      return describe(circle.__data__.correspondsTo);
    },
    /** The strips are ready before their outlines are drawn, so they can be read even if drawing fails. */
    traced: () => {
      const opened = stripView.classed('active');
      stripView.classed('active', true);
      try {
        return recorder.traced();
      } finally {
        stripView.classed('active', opened);
      }
    },
    centreOnScreen: (group) => {
      const box = polylist[group].tiles[0].this.querySelector('path.interior').getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    },
    highlighted: () => document.querySelectorAll('.crop-vertex.selected').length,
  };
`;

class CropView {
  app: LegacyApp;
  private readonly session: Session;

  private constructor(session: Session, app: LegacyApp) {
    this.session = session;
    this.app = app;
  }

  private static async openPage(session: Session, text: string): Promise<LegacyApp> {
    const app = await session.open();
    await app.run(PAGE_HELPERS);
    await app.load(text);
    return app;
  }

  static async open(session: Session, text: string): Promise<CropView> {
    const app = await CropView.openPage(session, text);
    await app.run('$("#patternCroppingSwitch").bootstrapSwitch("state", true);');
    await app.page.waitForSelector('.modal-backdrop', { state: 'detached' });
    // At 1:1 nothing lies under the bar for resizing the canvas. The ids of the two zoom toolbars are swapped.
    await app.page.click('#traceOrigZoom');
    return new CropView(session, app);
  }

  private async apply(action: Action): Promise<object> {
    const { page } = this.app;
    switch (action.do) {
      case 'enterCropView':
        await page.click('#cropDesign');
        // The palette slides away, and would cover some of the points until then.
        await page.waitForFunction(
          "document.querySelector('#assembleSvgToolbar').style.left === '5px' && !d3.select('.palette-container').node().parentNode.__transition__",
        );
        return action;
      case 'exitCropView':
        await page.click('#exitCropView');
        return action;
      case 'selectAll':
        await page.click('#selectAll');
        return action;
      case 'reset':
        await page.click('#unselectAll');
        return action;
      case 'trace':
        await page.click('#stripView');
        return action;
      case 'tileView':
        await page.click('#tileView');
        return action;
      case 'cropSwitch':
        await this.app.run('$("#cropMode").bootstrapSwitch("state", args);', action.on);
        return action;
      case 'cropFeature':
        await this.app.run('$("#patternCroppingSwitch").bootstrapSwitch("state", args);', action.on);
        return action;
      case 'moveGroup': {
        // At 1:1 a pixel on the screen is one on the canvas.
        const { x, y } = await this.app.read<{ x: number; y: number }>(
          `driver.centreOnScreen(${action.group})`,
        );
        const [dx, dy] = action.by;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + dx, y + dy, { steps: 4 });
        await page.mouse.up();
        return action;
      }
      case 'deleteGroup':
        await this.app.run(
          "selection.clear(); selection.set(polylist[args].this, { type: 'group' }); deleteHandler();",
          action.group,
        );
        return action;
      case 'saveAndOpen': {
        const file = await saveAfterDragging(this.app);
        await this.app.close();
        this.app = await CropView.openPage(this.session, file);
        return { ...action, file };
      }
      case 'click': {
        const at = await this.app.read<{ x: number; y: number }>(
          `driver.locate(${JSON.stringify(action.point)})`,
        );
        const hit = await this.app.read(`driver.hit(${JSON.stringify(at)})`);
        await page.mouse.click(at.x, at.y);
        return { do: 'click', point: hit };
      }
    }
  }

  /** The state after each action, with the strips if the action was to open strip view. */
  async run(actions: readonly Action[]): Promise<unknown[]> {
    const steps = [];
    for (const action of actions) {
      const applied = await this.apply(action);
      const crop = await this.app.read('driver.crop()');
      const highlighted = await this.app.read('driver.highlighted()');
      const traced = action.do === 'trace' ? await this.trace() : undefined;
      steps.push({ action: applied, crop, highlighted, traced });
    }
    return steps;
  }

  /** Without the uncropped strands, which are the same as in the recording of the design itself. */
  private async trace(): Promise<unknown> {
    const opened = await this.app.read<boolean>("stripView.classed('active')");
    const { merged: _merged, ...traced } = await this.app.read<Record<string, unknown>>('driver.traced()');
    if (opened) return traced;
    const error = this.app.messages.findLast((text) => text.startsWith('error'));
    return { stripViewFailed: error?.split('\n')[0] ?? null, ...traced };
  }
}

const vertex = (tile: number, index: number, group = 0): Action => ({
  do: 'click',
  point: { kind: 'vertex', group, tile, index },
});
const midpoint = (tile: number, index: number, group = 0): Action => ({
  do: 'click',
  point: { kind: 'edgeMidpoint', group, tile, index },
});
const center = (tile: number, group = 0): Action => ({ do: 'click', point: { kind: 'center', group, tile } });

const DESIGN = 'starter/hexagons';
const SQUARES = 'starter/squares';

interface SavedDesign {
  polylist: { transform: number[][] }[];
}

/** starter/hexagons and a copy of the group, turned by 0.3 rad and moved to its right. */
async function twoGroups(session: Session): Promise<string> {
  const app = await session.open();
  await app.load(corpusText(DESIGN));
  await app.run("selection.set(polylist[0].this, { type: 'group' }); copyHandler();");
  const saved = JSON.parse(await app.save()) as SavedDesign;
  await app.close();
  const [first, second] = saved.polylist;
  if (!first || !second) throw new Error('There is no second group');
  const [x, y] = [first.transform[0]?.[2] ?? 0, first.transform[1]?.[2] ?? 0];
  const [cos, sin] = [0.955336, 0.29552];
  second.transform = [
    [cos, -sin, x + 320],
    [sin, cos, y - 20],
    [0, 0, 1],
  ];
  return JSON.stringify(saved);
}

const scenario: Scenario = async (session) => {
  const run = async (about: string, input: string | null, actions: readonly Action[]) => {
    const view = await CropView.open(session, input ?? corpusText(DESIGN));
    const steps = await view.run(actions);
    const betaError = await view.app.read('$("#betaError").text().trim()');
    await view.app.close();
    return { about, steps, betaError };
  };

  const input = await twoGroups(session);
  return {
    about:
      'Every step has the crop selection after the action, and for a trace the strips. A point is named by the circle that took the click. The hull code sorts the points by x, then y, so their order says nothing about the order of the clicks. onDeletedTiles has the positions of points whose group was deleted, which the app keeps until crop view or strip view opens.',
    oneGroup: {
      design: DESIGN,
      runs: [
        await run('Points one at a time. Fewer than three crop nothing.', null, [
          { do: 'enterCropView' },
          vertex(0, 3),
          midpoint(4, 1),
          { do: 'trace' },
          { do: 'tileView' },
          center(6),
          { do: 'trace' },
          { do: 'tileView' },
          vertex(5, 0),
          center(2),
          { do: 'trace' },
          { do: 'tileView' },
          midpoint(4, 1),
          center(6),
          center(2),
          { do: 'trace' },
        ]),
        await run('Select All and Reset.', null, [
          { do: 'enterCropView' },
          { do: 'selectAll' },
          { do: 'trace' },
          { do: 'tileView' },
          center(2),
          { do: 'reset' },
          { do: 'trace' },
        ]),
        await run(
          'The crop switch does not clear the cached trace, so it only works together with a change of points.',
          null,
          [
            { do: 'enterCropView' },
            center(0),
            center(1),
            center(2),
            { do: 'cropSwitch', on: false },
            { do: 'trace' },
            { do: 'tileView' },
            { do: 'cropSwitch', on: true },
            { do: 'trace' },
            { do: 'tileView' },
            center(5),
            { do: 'trace' },
            { do: 'tileView' },
            { do: 'cropSwitch', on: false },
            { do: 'trace' },
          ],
        ),
        await run('Turning the feature off warns, but the design stays cropped.', null, [
          { do: 'enterCropView' },
          center(0),
          center(1),
          center(2),
          { do: 'exitCropView' },
          { do: 'cropFeature', on: false },
          { do: 'trace' },
        ]),
        await run(
          'Here a strand still counts as crossing at a tile edge although every other strand there is cropped away. Drawing the outlines fails and strip view does not open.',
          null,
          [{ do: 'enterCropView' }, center(0), center(1), center(4), { do: 'trace' }],
        ),
      ],
    },
    savedFiles: {
      design: DESIGN,
      about: 'Files store crop points as canvas positions, which must match exactly when the file is opened.',
      runs: [
        await run('Saved after choosing points.', null, [
          { do: 'enterCropView' },
          vertex(0, 3),
          midpoint(4, 1),
          vertex(5, 0),
          center(2),
          { do: 'exitCropView' },
          { do: 'saveAndOpen' },
          { do: 'trace' },
        ]),
        await run(
          'The group is dragged after choosing points. They are only moved along when crop view or strip view opens, so the file still has the old positions and none of them match.',
          null,
          [
            { do: 'enterCropView' },
            center(0),
            center(1),
            center(2),
            { do: 'exitCropView' },
            { do: 'moveGroup', group: 0, by: [40, 25] },
            { do: 'saveAndOpen' },
            { do: 'trace' },
          ],
        ),
        await run('The same with strip view opened before saving, which moves the points along.', null, [
          { do: 'enterCropView' },
          center(0),
          center(1),
          center(2),
          { do: 'exitCropView' },
          { do: 'moveGroup', group: 0, by: [40, 25] },
          { do: 'trace' },
          { do: 'tileView' },
          { do: 'saveAndOpen' },
          { do: 'trace' },
        ]),
      ],
    },
    coincidentPoints: {
      design: SQUARES,
      runs: [
        await run(
          'Here the vertices of neighbouring tiles have exactly the same position. After opening the file, all of them are selected and not just the one that was clicked.',
          corpusText(SQUARES),
          [
            { do: 'enterCropView' },
            vertex(2, 0),
            vertex(2, 1),
            vertex(9, 2),
            { do: 'exitCropView' },
            { do: 'trace' },
            { do: 'tileView' },
            { do: 'saveAndOpen' },
            { do: 'trace' },
          ],
        ),
      ],
    },
    tileEdges: {
      design: DESIGN,
      runs: [
        await run('The crop line runs along the edges of one tile, where its strands start and end.', null, [
          { do: 'enterCropView' },
          ...[0, 1, 2, 3, 4, 5].map((index) => vertex(2, index)),
          { do: 'trace' },
        ]),
      ],
    },
    twoGroups: {
      input,
      runs: [
        await run('Points in both groups, then only in the first.', input, [
          { do: 'enterCropView' },
          center(1),
          vertex(5, 1),
          midpoint(3, 2, 1),
          vertex(6, 3, 1),
          { do: 'trace' },
          { do: 'tileView' },
          midpoint(3, 2, 1),
          vertex(6, 3, 1),
          center(4),
          { do: 'trace' },
          { do: 'tileView' },
          { do: 'selectAll' },
          { do: 'trace' },
        ]),
        await run(
          'A group is deleted together with its crop points. Two are left, so nothing is cropped.',
          input,
          [
            { do: 'enterCropView' },
            center(1),
            vertex(5, 1),
            midpoint(3, 2, 1),
            vertex(6, 3, 1),
            { do: 'exitCropView' },
            { do: 'deleteGroup', group: 1 },
            { do: 'trace' },
          ],
        ),
      ],
    },
  };
};

export default scenario;
