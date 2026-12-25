// Painting strips, the sidebar that lists them, and what a saved file keeps of it.

import { corpusText, type DesignName, type LegacyApp, type Session } from '../harness.ts';

/** [group, strip]. Strips are numbered from 0 in each group. */
export type StripRef = readonly [number, number];
/** [colour, row]: a strip's place in the sidebar before the action. Colours are in the order of `colors`. */
export type SidebarRow = readonly [number, number];
/** [group, tile, edge] */
export type EdgeRef = readonly [number, number, number];

/**
 * One thing the user did and the state it led to. In `after`:
 *
 * strips      for each group, for each strip, the [tile, strand] pairs it runs through. The strand is an
 *             index in the placed tile's own list, before cropping.
 * cutStrips   the same with indexes in the list left after cropping. Only there when cropping changed it.
 * colors      colours in sidebar order, each with its strips as [group, strip]
 * sidebar     what the sidebar shows
 * motif       the new motif of an edited tile, and in `strands` what every placed copy got from it, in the
 *             order that strand indexes refer to. Ends are [edge, proportion].
 * file        the text of the saved file, or `error` if saving threw
 */
export interface Step {
  readonly do: { readonly kind: string; readonly [detail: string]: unknown };
  readonly after?: unknown;
}

const PAGE_HELPERS = `
  const groups = () => recorder.list(traceCanvas.selectAll('g.group')[0], (node) => node.__data__);
  const click = (node) => {
    if (!node) throw new Error('Nothing to click');
    node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  };
  const slots = () => sidebarForm.selectAll('.color-slot')[0];
  const rows = (color) => Array.from(slots()[color].querySelectorAll('li.strip-table-li'));
  const strips = (strandIndex) => recorder.list(groups(), (group, g) =>
    recorder.list(group.strips, (strip) =>
      recorder.list(strip.patternList, ({ pattern }) => [pattern.id[0], strandIndex(pattern, g)])));

  window.painting = {
    click,
    traced: () => {
      const uncropped = strips((pattern, g) =>
        _.indexOf(polylist[g].tiles[pattern.id[0]].patterns, pattern.assembleCounterpart));
      const cropped = strips((pattern) => pattern.id[1]);
      const same = JSON.stringify(uncropped) === JSON.stringify(cropped);
      return { strips: uncropped, ...(same ? {} : { cutStrips: cropped }), ...painting.colors() };
    },
    colors: () => ({
      colors: recorder.colors(),
      sidebar: {
        rows: recorder.list(slots(), (slot) => ({
          label: slot.querySelector('.colorLabel').textContent.trim(),
          strips: recorder.list(slot.querySelectorAll('li.strip-table-li'), (row) => row.textContent.trim()),
        })),
        resetAllShown: $('#resetAllStrips').css('display') !== 'none',
        emptyMessageShown: $('#noneSoFar').css('display') !== 'none',
      },
    }),
    clickStrip: ([group, strip]) => click(groups()[group].strips[strip].this),
    unassign: ([color, row]) => click(rows(color)[row].querySelector('a')),
    drag: ([fromColor, fromRow], [toColor, toRow]) => {
      const dataTransfer = new DataTransfer();
      const send = (node, type) =>
        node.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
      const item = rows(fromColor)[fromRow];
      const others = rows(toColor).filter((row) => row !== item);
      const neighbour = others[Math.max(toRow - 1, 0)];
      send(item, 'dragstart');
      // Dragging over a row puts the gap on one side of it, and dragging over it again on the other.
      for (let i = 0; i < 3; i++) {
        send(neighbour, 'dragover');
        const gap = document.querySelector('.sortable-placeholder');
        const position = Array.from(neighbour.parentNode.children).filter((row) => row !== item).indexOf(gap);
        if (position === toRow) return send(gap, 'drop');
      }
      throw new Error('Could not drag the strip there');
    },
    // Copies of a tile share their vertices, so a vertex has to be looked up through the tile's element.
    cropPoint: ({ kind, group, tile, index }) => {
      const tileNode = polylist[group].tiles[tile].this;
      const node = kind === 'center' ? tileNode
        : d3.select(tileNode).selectAll(kind === 'vertex' ? '.vertex' : '.edge')[0][index];
      return assembleCropCanvas.selectAll('.crop-vertex').filter((d) => d.correspondsTo === node).node();
    },
    placedStrands: (polygonID) => {
      const end = ({ edge, proportion }) => [edge.index, recorder.round(proportion)];
      const tile = _.find(_.flatten(recorder.list(polylist, (group) => group.tiles)), { polygonID });
      return recorder.list(tile.patterns, (p) => ({
        start: end(p.start),
        end: end(p.end),
        corners: recorder.list(p.internalVertices, recorder.point),
      }));
    },
  };
`;

export interface MotifEdit {
  readonly motif?: string;
  readonly param1?: number;
  readonly param2?: number;
}

export interface CropPointRef {
  readonly kind: 'vertex' | 'edgeMidpoint' | 'center';
  readonly group: number;
  readonly tile: number;
  readonly index?: number;
}

/** Uses the legacy app like someone painting strips, and writes down every step. */
export class PaintSession {
  readonly steps: Step[] = [];
  private readonly session: Session;
  private current: LegacyApp | null = null;
  private file = '';

  private constructor(session: Session) {
    this.session = session;
  }

  static async open(session: Session, design: DesignName): Promise<PaintSession> {
    const painter = new PaintSession(session);
    await painter.openFile(corpusText(design));
    painter.steps.push({ do: { kind: 'open', design } });
    return painter;
  }

  get app(): LegacyApp {
    if (!this.current) throw new Error('No design is open');
    return this.current;
  }

  private async openFile(text: string): Promise<void> {
    await this.current?.close();
    this.current = await this.session.open();
    await this.current.run(PAGE_HELPERS);
    await this.current.load(text);
  }

  private async record(action: Step['do'], state: string): Promise<void> {
    this.steps.push({ do: action, after: await this.app.read(state) });
  }

  async finish(): Promise<{ steps: readonly Step[] }> {
    await this.app.close();
    return { steps: this.steps };
  }

  async openStripView(): Promise<void> {
    await this.app.openStripView();
    if (!(await this.app.read('stripView.classed("active")'))) throw new Error('Strip view did not open');
    await this.record({ kind: 'openStripView' }, 'painting.traced()');
  }

  async openTileView(): Promise<void> {
    await this.app.openTileView();
    this.steps.push({ do: { kind: 'openTileView' } });
  }

  /** Chooses the colour, then clicks the strips in the given order. */
  async paint(color: string, strips: readonly StripRef[]): Promise<void> {
    const via = await this.pickColor('#traceTab .toolbar .sp-replacer', color);
    for (const strip of strips) await this.app.run('painting.clickStrip(args)', strip);
    await this.record({ kind: 'paint', color, via, strips }, 'painting.colors()');
  }

  private async pickColor(button: string, color: string): Promise<'swatch' | 'typed'> {
    const { page } = this.app;
    await page.locator(button).click();
    const picker = page.locator('.sp-container:visible');
    const channels = [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16));
    const swatch = picker.locator(`.sp-thumb-el[data-color="rgb(${channels.join(', ')})"]`);
    const via = (await swatch.count()) > 0 ? 'swatch' : 'typed';
    if (via === 'swatch') {
      await swatch.first().click();
    } else {
      const input = picker.locator('.sp-input');
      if (!(await input.isVisible())) await picker.locator('.sp-palette-toggle').click();
      await input.fill(color);
      await input.press('Enter');
    }
    await page.locator('#traceTab .toolbar > span').click();
    await picker.waitFor({ state: 'hidden' });
    return via;
  }

  /** `to` is the row where the strip ends up. */
  async drag(from: SidebarRow, to: SidebarRow): Promise<void> {
    await this.app.run('painting.drag(args[0], args[1])', [from, to]);
    await this.record({ kind: 'dragStrip', from, to }, 'painting.colors()');
  }

  async unassign(at: SidebarRow): Promise<void> {
    await this.app.run('painting.unassign(args)', at);
    await this.record({ kind: 'unassignStrip', at }, 'painting.colors()');
  }

  /** `at` is the colour's place in the sidebar. */
  async recolor(at: number, color: string): Promise<void> {
    const via = await this.pickColor(`.color-slot:nth-child(${at + 1}) .sp-replacer`, color);
    await this.record({ kind: 'recolorGroup', at, color, via }, 'painting.colors()');
  }

  async resetAll(): Promise<void> {
    await this.app.run('painting.click(document.querySelector("#resetAllStrips a"))');
    await this.record({ kind: 'resetAll' }, 'painting.colors()');
  }

  async save(): Promise<void> {
    this.file = await this.app.save();
    this.steps.push({ do: { kind: 'save' }, after: { file: this.file } });
  }

  /** For a save that is expected to throw. */
  async saveFails(): Promise<void> {
    const error = await this.app.read<string | null>(
      '(() => { try { saveToFileWithTitle("recording.slfm"); return null; } catch (e) { return String(e); } })()',
    );
    if (error === null) throw new Error('The file was saved');
    this.steps.push({ do: { kind: 'save' }, after: { error } });
  }

  /** Opens the last saved file on a fresh page. */
  async reopen(): Promise<void> {
    await this.openFile(this.file);
    this.steps.push({ do: { kind: 'reopenSavedFile' } });
  }

  /**
   * Opens the pattern editor from the tile's button, changes what is given and confirms.
   * With nothing to change it confirms what the editor opened with.
   */
  async editMotif(polygonID: number, change: MotifEdit): Promise<void> {
    await this.app.run(
      `const tiles = recorder.list(assembleSVGDrawer.palettePolygons, (tile) => tile.polygonID);
       painting.click(assemblePaletteButtons.selectAll('a')[0][tiles.indexOf(args.polygonID)]);
       if (args.motif !== undefined) patternSelectize.setValue(_.findIndex(patternOptions, { name: args.motif }) + '');
       if (args.param1 !== undefined) patternSlider1.setValue(args.param1);
       if (args.param2 !== undefined) patternSlider2.setValue(args.param2);
       if ($('#confirmPattern').attr('disabled')) throw new Error('The editor does not accept this motif');
       painting.click(document.querySelector('#confirmPattern'));`,
      { polygonID, ...change },
    );
    await this.record(
      { kind: 'editMotif', polygonID, change },
      `{
        motif: recorder.motif(_.find(assembleSVGDrawer.palettePolygons, { polygonID: ${polygonID} })),
        strands: painting.placedStrands(${polygonID}),
      }`,
    );
  }

  /** Clicks crop points one by one, which selects them or takes them out again. */
  async clickCropPoints(points: readonly CropPointRef[]): Promise<void> {
    await this.app.run(
      `cropDesignClick();
       recorder.list(args, (point) => painting.click(painting.cropPoint(point)));
       painting.click(document.querySelector('#exitCropView'));`,
      points,
    );
    await this.record({ kind: 'clickCropPoints', points }, 'recorder.crop()');
  }

  async resetCrop(): Promise<void> {
    await this.app.run(
      `cropDesignClick();
       painting.click(document.querySelector('#unselectAll'));
       painting.click(document.querySelector('#exitCropView'));`,
    );
    await this.record({ kind: 'resetCrop' }, 'recorder.crop()');
  }

  /** Clicks a joined edge, which splits its group in two. */
  async breakEdge([group, tile, edge]: EdgeRef): Promise<void> {
    await this.app.run(
      `const node = polylist[args[0]].tiles[args[1]].edges[args[2]].this;
       if (!d3.select(node).classed('joined')) throw new Error('That edge is not joined');
       edgeClick(node);`,
      [group, tile, edge],
    );
    await this.record({ kind: 'breakEdge', edge: [group, tile, edge] }, 'recorder.groups()');
  }

  /** Clicks two edges. The group of the first one moves to the second. */
  async joinEdges(moving: EdgeRef, fixed: EdgeRef): Promise<void> {
    await this.app.run(
      `window.movingEdge = polylist[args[0][0]].tiles[args[0][1]].edges[args[0][2]].this;
       const fixed = polylist[args[1][0]].tiles[args[1][1]].edges[args[1][2]].this;
       edgeClick(movingEdge);
       edgeClick(fixed);`,
      [moving, fixed],
    );
    await this.app.page.waitForFunction('d3.select(movingEdge).classed("joined")');
    await this.record({ kind: 'joinEdges', moving, fixed }, 'recorder.groups()');
  }

  async copyGroup(group: number): Promise<void> {
    await this.app.run('groupClick.call(polylist[args].this); copyHandler();', group);
    await this.record({ kind: 'copyGroup', group }, 'recorder.groups()');
  }

  async deleteGroup(group: number): Promise<void> {
    await this.app.run('groupClick.call(polylist[args].this); deleteHandler();', group);
    await this.record({ kind: 'deleteGroup', group }, 'recorder.groups()');
  }
}

const RED = '#f44336';
const GREEN = '#4caf50';
const PALE_RED = '#ffcdd2';
const CUSTOM = '#12ab9f';

async function paintSaveReopen(session: Session) {
  const painter = await PaintSession.open(session, 'starter/848');
  await painter.openStripView();
  await painter.paint(RED, [
    [0, 4],
    [0, 9],
    [0, 2],
  ]);
  await painter.paint(GREEN, [
    [0, 7],
    [0, 1],
  ]);
  await painter.paint(CUSTOM, [
    [0, 5],
    [0, 3],
    [0, 11],
    [0, 30],
  ]);
  // already red, then already green
  await painter.paint(GREEN, [
    [0, 9],
    [0, 9],
  ]);
  // the only strip of a colour takes that colour with it
  await painter.paint(PALE_RED, [[0, 20]]);
  await painter.paint(RED, [[0, 20]]);
  await painter.save();
  await painter.reopen();
  await painter.saveFails();
  await painter.openStripView();
  await painter.save();
  return painter.finish();
}

async function sidebar(session: Session) {
  const painter = await PaintSession.open(session, 'starter/848');
  await painter.openStripView();
  await painter.paint(RED, [
    [0, 4],
    [0, 9],
    [0, 2],
  ]);
  await painter.paint(GREEN, [[0, 7]]);
  await painter.paint(CUSTOM, [
    [0, 5],
    [0, 3],
    [0, 11],
    [0, 30],
  ]);
  await painter.paint(PALE_RED, [
    [0, 13],
    [0, 14],
  ]);
  await painter.drag([2, 3], [2, 1]);
  await painter.drag([2, 0], [2, 2]);
  await painter.drag([2, 0], [0, 1]);
  await painter.drag([3, 1], [0, 0]);
  // the last strip of a colour
  await painter.drag([1, 0], [2, 1]);
  await painter.unassign([0, 2]);
  await painter.recolor(1, '#1a237e');
  await painter.recolor(1, '#654321');
  await painter.unassign([2, 0]);
  await painter.paint(GREEN, [
    [0, 21],
    [0, 22],
  ]);
  // two entries with one colour, and then a brush that matches both
  await painter.recolor(2, RED);
  await painter.paint(RED, [
    [0, 25],
    [0, 22],
  ]);
  await painter.openTileView();
  await painter.openStripView();
  await painter.save();
  await painter.resetAll();
  await painter.paint(GREEN, [[0, 1]]);
  await painter.reopen();
  await painter.openStripView();
  return painter.finish();
}

export default async function paint(session: Session): Promise<unknown> {
  return {
    paintSaveReopen: await paintSaveReopen(session),
    sidebar: await sidebar(session),
  };
}
