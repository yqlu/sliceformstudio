// The pattern editor dialog: what it opens on, what it offers, and what each control does to the tile.
// The other motif scenarios use the page code and the actions defined here.
import { corpusText, type DesignName, type LegacyApp, type Session } from '../harness.ts';
import type { Scenario } from '../scenario.ts';

export type MotifName = 'Star' | 'Rosette' | 'Extended Rosette' | 'Hankin' | 'Infer' | 'Custom';

/** Tiles are positions in the palette, templates are positions in the "Patterns" list. */
export type Action =
  | { do: 'open'; tile: number }
  | { do: 'close' }
  | { do: 'confirm' }
  /** Drop a copy of a palette tile on the canvas. */
  | { do: 'place'; tile: number }
  | { do: 'motif'; name: MotifName }
  | { do: 'slider'; which: 1 | 2; value: number }
  /** Type into the text field of a slider and leave it. */
  | { do: 'sliderText'; which: 1 | 2; text: string }
  /** The three fields of "Extends from every _ edge(s) starting from edge _ and spans _", in that order. */
  | { do: 'edgeRule'; interval: string; start: string; span: string }
  | { do: 'edgeList'; text: string }
  | { do: 'symmetry'; value: 'mirrorCrop' | 'mirrorNoCrop' | 'noMirror' }
  | { do: 'startOffset' | 'endOffset' | 'controlPoints'; value: number }
  | { do: 'addTemplate' | 'deleteTemplates' }
  | { do: 'selectTemplate'; template: number }
  /** Select templates without the list's change event. The mouse can't do this: see "selecting several". */
  | { do: 'forceSelection'; templates: number[] }
  /** Move a control point by [x, y] px. */
  | { do: 'drag'; template: number; point: number; by: [number, number] }
  | { do: 'inferSwitch'; on: boolean }
  // The rest use the real mouse and keyboard.
  | { do: 'openDropdown' | 'leaveDropdown' }
  | { do: 'hoverMotif' | 'pickMotif'; name: MotifName }
  | { do: 'clickTemplate'; template: number; ctrl: boolean }
  | { do: 'mouseDrag'; template: number; point: number; by: [number, number] };

export type TileInput = { sides: number } | { lengths: string; angles: string };

const PAGE_CODE = `window.editor = (() => {
  const { list, point, round } = recorder;

  // Dialogs open and close at once, so nothing has to wait for them.
  $.support.transition = false;

  const errors = [];
  const logError = console.error;
  console.error = (...parts) => {
    errors.push(String(parts[0]).trim());
    logError.apply(console, parts);
  };
  // What goes wrong in a handler of a clicked button or a real mouse event is not thrown here.
  window.addEventListener('error', ({ error }) => errors.push('uncaught ' + error.name + ': ' + error.message));
  /** Runs f and returns the errors it logged or threw. */
  const attempt = (f) => {
    errors.length = 0;
    try {
      f();
    } catch (error) {
      errors.push('uncaught ' + error.name + ': ' + error.message);
    }
    return errors.slice();
  };

  const tile = () => patternEditSVGDrawer.getTile();
  const end = (e) => [e.edge.index, round(e.proportion), round(e.angle)];
  const strands = (t) =>
    list(t.patterns, (p) => ({
      start: end(p.start),
      end: end(p.end),
      corners: list(p.internalVertices, point),
      stops: p.intersectedVertices
        ? list(p.intersectedVertices, (v) => [round(v.coords[0]), round(v.coords[1]), v.intersect ? 1 : 0])
        : null,
    }));
  /**
   * A template is drawn by isSymmetric and isCropped. They normally follow from its symmetry, but a new
   * template says mirrorNoCrop and is drawn like mirrorCrop until its fields are applied to it.
   */
  const motif = (t) => {
    const out = recorder.motif(t);
    if (out && out.templates)
      list(out.templates, (x, i) => Object.assign(x, _.pick(t.customTemplate[i], ['isSymmetric', 'isCropped'])));
    return out;
  };
  const templates = (t) =>
    motif({ patternParams: { index: patternOptions.length - 1 }, customTemplate: t.customTemplate }).templates;
  const vertices = (t) => list(t.vertices, (v) => [v.x, v.y]);

  const checked = (name) => $('form input[name=' + name + '][type=radio]:checked').val();
  const selected = () => list($('#customPatternSelect').val() || [], Number);
  const form = () => ({
    selected: selected(),
    edges: checked('edgeRadios'),
    interval: $('#patternInterval').val(),
    start: $('#patternStart').val(),
    span: $('#patternDepth').val(),
    edgeList: $('#manualEdges').val(),
    startOffset: startOffset.getValue(),
    endOffset: endOffset.getValue(),
    controlPoints: degreesOfFreedom.getValue(),
    symmetry: checked('symmetryRadios'),
  });

  /** What the dialog shows. */
  const state = () => {
    const t = tile();
    const motif = patternOptions[patternSelectize.items[0]];
    return {
      motif: motif.name,
      sliders:
        motif.parameters.length === 2
          ? {
              [$('#patternLabel1').text()]: patternSlider1.getValue(),
              [$('#patternLabel2').text()]: patternSlider2.getValue(),
            }
          : undefined,
      form: motif.name === 'Custom' ? form() : undefined,
      templates: t.customTemplate ? templates(t) : undefined,
      strands: strands(t),
      outsideWarning: $('#patternOutsideWarning').css('display') !== 'none',
      canConfirm: !$('#confirmPattern').attr('disabled'),
    };
  };

  const paletteTile = (position) => {
    const t = assembleSVGDrawer.palettePolygons[position];
    return { polygonID: t.polygonID, motif: motif(t), strands: strands(t) };
  };

  /** Placed tiles as [group, tile], with copies that have the same strands listed together. */
  const placed = (polygonID) => {
    const found = [];
    list(polylist, (g, i) =>
      list(g.tiles, (t, j) => {
        if (t.polygonID !== polygonID) return;
        const theirs = strands(t);
        const key = JSON.stringify([motif(t), theirs]);
        const same = _.find(found, (f) => f.key === key);
        if (same) same.copies.push([i, j]);
        else found.push({ key, copies: [[i, j]], motif: motif(t), strands: theirs });
      }),
    );
    return list(found, (f) => _.omit(f, 'key'));
  };

  /** Entering the field and leaving it both redraw the tile. Only what the new text leads to counts. */
  const type = (selector, text) => {
    attempt(() => $(selector).triggerHandler('focus'));
    errors.length = 0;
    $(selector).val(text).triggerHandler('blur');
  };

  const drag = ({ template, point: position, by }) => {
    const helper = d3.select(tile().this).selectAll('g.patternHelper')[0][template];
    const node = $(helper).find('circle.patternHandle')[position];
    const handle = (name) => dragPatternHandleEdit.on(name).call(node, node.__data__, position);
    d3.event = { dx: by[0], dy: by[1] };
    handle('dragstart');
    handle('drag');
    handle('dragend');
    d3.event = null;
  };

  const slider = (which) => (which === 1 ? patternSlider1 : patternSlider2);
  const actions = {
    open: (a) => assemblePaletteButtons.selectAll('a')[0][a.tile].click(),
    close: () => $('#patternModal .modal-footer [data-dismiss=modal]')[0].click(),
    confirm: () => $('#confirmPattern')[0].click(),
    place: (a) => enterCanvas(assemblePaletteContainer.selectAll('g.group')[0][a.tile]),
    motif: (a) => patternSelectize.setValue(String(_.findIndex(patternOptions, (o) => o.name === a.name))),
    slider: (a) => slider(a.which).setValue(a.value),
    sliderText: (a) => $(slider(a.which).exact).find('.sliderText').val(a.text).triggerHandler('blur'),
    edgeRule: (a) => {
      attempt(() => type('#patternInterval', a.interval));
      attempt(() => type('#patternStart', a.start));
      type('#patternDepth', a.span);
    },
    edgeList: (a) => type('#manualEdges', a.text),
    symmetry: (a) => $('input[name=symmetryRadios][value=' + a.value + ']').prop('checked', true).change(),
    startOffset: (a) => startOffset.setValue(a.value),
    endOffset: (a) => endOffset.setValue(a.value),
    controlPoints: (a) => degreesOfFreedom.setValue(a.value),
    addTemplate: () => $('#newCustomPattern')[0].click(),
    deleteTemplates: () => $('#deleteCustomPattern')[0].click(),
    selectTemplate: (a) => $('#customPatternSelect').val(String(a.template)).change(),
    forceSelection: (a) => $('#customPatternSelect').val(list(a.templates, String)),
    drag,
    inferSwitch: (a) => $('#patternInferSwitch').bootstrapSwitch('state', a.on),
  };

  return {
    act: (action) => attempt(() => actions[action.do](action)),
    attempt,
    errors,
    offered: () => list(_.sortBy(_.values(patternSelectize.options), 'index'), (o) => o.name),
    paletteTile,
    placed,
    state,
    strands,
    templates,
    tile,
    vertices,
  };
})();`;

/** A page with an empty design, or a design from the corpus, ready for `perform`. */
export async function openEditorPage(
  session: Session,
  start: { tiles: readonly TileInput[] } | { design: DesignName },
): Promise<LegacyApp> {
  const app = await session.open();
  if ('design' in start) {
    await app.load(corpusText(start.design));
  } else {
    await app.run('$("#customTile").click();');
    for (const tile of start.tiles) {
      if ('sides' in tile) await app.run('sideNumberSlider.setValue(args); addToLineupClick();', tile.sides);
      else {
        await app.run(
          '$("#sidelengths").val(args.lengths); $("#interiorAngles").val(args.angles); addToLineupManualClick();',
          tile,
        );
      }
    }
    const count = await app.read<number>('assembleSVGDrawer.palettePolygons.length');
    if (count !== start.tiles.length)
      throw new Error(`Only ${count} of ${start.tiles.length} tiles were added`);
  }
  await app.page.waitForFunction('$(".modal-backdrop").length === 0');
  await app.run(PAGE_CODE);
  return app;
}

/** The palette as an .slfm file and as polygons, so that a session can be replayed without the legacy app. */
export async function recordPalette(app: LegacyApp) {
  return {
    slfm: await app.save(),
    palette: await app.read<{ polygonID: number; vertices: [number, number][] }[]>(
      `recorder.list(assembleSVGDrawer.palettePolygons, (tile) => ({
        polygonID: tile.polygonID,
        vertices: editor.vertices(tile),
      }))`,
    ),
  };
}

/** Does what a user would do. Returns the errors that were logged or thrown. */
export async function perform(app: LegacyApp, action: Action): Promise<string[]> {
  const { page } = app;
  const option = (name: string) =>
    page.locator('.selectize-dropdown-content .option', { hasText: new RegExp(`^${name}$`) });
  switch (action.do) {
    case 'openDropdown':
    case 'leaveDropdown':
    case 'hoverMotif':
    case 'pickMotif':
    case 'clickTemplate':
    case 'mouseDrag':
      await app.run('editor.errors.length = 0;');
      break;
    default:
      return app.read<string[]>(`editor.act(${JSON.stringify(action)})`);
  }
  switch (action.do) {
    case 'openDropdown':
      await page.click('#patternModal .selectize-input');
      await option('Custom').waitFor();
      break;
    case 'leaveDropdown':
      await page.keyboard.press('Escape');
      await option('Custom').waitFor({ state: 'hidden' });
      break;
    case 'hoverMotif':
      await option(action.name).hover();
      break;
    case 'pickMotif':
      await option(action.name).click();
      await option('Custom').waitFor({ state: 'hidden' });
      break;
    case 'clickTemplate':
      await page
        .locator('#customPatternSelect option')
        .nth(action.template)
        .click({ modifiers: action.ctrl ? ['Control'] : [] });
      break;
    case 'mouseDrag': {
      const handle = page
        .locator('#patternEditSvg g.patternHelper')
        .nth(action.template)
        .locator('circle.patternHandle')
        .nth(action.point);
      await handle.scrollIntoViewIfNeeded();
      const box = await handle.boundingBox();
      if (!box) throw new Error('The control point is not visible');
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + action.by[0], y + action.by[1]);
      await page.mouse.up();
      break;
    }
  }
  return app.read<string[]>('editor.errors');
}

/** Actions that only prepare the next one, so what they lead to is not recorded. */
export const quietly = (...actions: Action[]) => actions.map((action) => ({ action, quiet: true }));

export type Step = Action | { action: Action; quiet: boolean };

/**
 * Performs the steps one after the other. Each is recorded with the errors it caused and what the dialog
 * shows next. For actions that end the dialog that is the palette tile and its placed copies instead.
 */
export async function recordSteps(app: LegacyApp, steps: readonly Step[]): Promise<object[]> {
  const recorded = [];
  let opened = 0;
  for (const step of steps) {
    const { action, quiet } = 'action' in step ? step : { action: step, quiet: false };
    if (action.do === 'open') opened = action.tile;
    const errors = await perform(app, action);
    const result: {
      action: Action;
      errors?: string[];
      offered?: string[];
      state?: object;
      palette?: object;
      placed?: object;
    } = { action };
    if (errors.length > 0) result.errors = errors;
    if (action.do === 'confirm' || action.do === 'close') {
      const tile = await app.read<{ polygonID: number }>(`editor.paletteTile(${opened})`);
      result.palette = tile;
      result.placed = await app.read<object[]>(`editor.placed(${tile.polygonID})`);
    } else if (!quiet) {
      if (action.do === 'open') result.offered = await app.read<string[]>('editor.offered()');
      result.state = await app.read<object>('editor.state()');
    }
    recorded.push(result);
  }
  return recorded;
}

interface EditorSession {
  about: string;
  start: { tiles: readonly TileInput[] } | { design: DesignName };
  steps: Step[];
}

const SQUARE_WITHIN_1_PX: TileInput = { lengths: '[1,1.015,1,1.015]', angles: '[90,90,90,90]' };
const TRAPEZOID: TileInput = { lengths: '[2,1,1,1]', angles: '[60,120,120,60]' };
const CONCAVE_HEXAGON: TileInput = { lengths: '', angles: '[72,72,216,72,72,216]' };

const OPEN: Action = { do: 'open', tile: 0 };
const CUSTOM: Action = { do: 'motif', name: 'Custom' };

const SESSIONS: EditorSession[] = [
  {
    about: 'a tile with no motif opens on Star if it is regular, otherwise on Hankin',
    start: { tiles: [{ sides: 8 }, TRAPEZOID, SQUARE_WITHIN_1_PX, { sides: 3 }] },
    steps: [
      OPEN,
      { do: 'close' },
      { do: 'open', tile: 1 },
      { do: 'open', tile: 2 },
      { do: 'open', tile: 3 },
      ...quietly({ do: 'inferSwitch', on: true }),
      OPEN,
      { do: 'open', tile: 1 },
      { do: 'motif', name: 'Infer' },
      { do: 'confirm' },
      { do: 'open', tile: 1 },
    ],
  },
  {
    about:
      'sliders go back to their defaults when the motif changes, and typed values are rounded and clamped',
    start: { tiles: [{ sides: 7 }] },
    steps: [
      OPEN,
      { do: 'slider', which: 1, value: 70 },
      { do: 'slider', which: 2, value: 3 },
      { do: 'motif', name: 'Rosette' },
      { do: 'motif', name: 'Star' },
      { do: 'motif', name: 'Hankin' },
      { do: 'slider', which: 2, value: 0.2 },
      { do: 'motif', name: 'Extended Rosette' },
      CUSTOM,
      { do: 'motif', name: 'Star' },
      { do: 'sliderText', which: 1, text: '200' },
      { do: 'sliderText', which: 1, text: '71.26' },
      { do: 'sliderText', which: 1, text: 'x' },
      { do: 'sliderText', which: 2, text: '9' },
      { do: 'sliderText', which: 1, text: '64.9' },
      { do: 'confirm' },
      OPEN,
    ],
  },
  {
    // A preview uses the exact default, 540/7 degrees for a Star. Choosing the motif rounds it to 77.1.
    about: 'hovering over a motif shows it with its default settings, or with the sliders if it is chosen',
    start: { tiles: [{ sides: 7 }] },
    steps: [
      OPEN,
      { do: 'motif', name: 'Hankin' },
      { do: 'slider', which: 1, value: 60 },
      { do: 'openDropdown' },
      { do: 'hoverMotif', name: 'Star' },
      { do: 'hoverMotif', name: 'Rosette' },
      { do: 'hoverMotif', name: 'Extended Rosette' },
      { do: 'hoverMotif', name: 'Hankin' },
      { do: 'hoverMotif', name: 'Custom' },
      { do: 'leaveDropdown' },
      { do: 'openDropdown' },
      { do: 'hoverMotif', name: 'Rosette' },
      { do: 'pickMotif', name: 'Star' },
      { do: 'openDropdown' },
      { do: 'pickMotif', name: 'Custom' },
    ],
  },
  {
    about: 'hovering over a motif keeps the templates of a Custom one, choosing another motif drops them',
    start: { tiles: [{ sides: 6 }] },
    steps: [
      ...quietly(OPEN, CUSTOM, { do: 'drag', template: 0, point: 0, by: [10, 15] }),
      { do: 'addTemplate' },
      { do: 'openDropdown' },
      { do: 'hoverMotif', name: 'Star' },
      { do: 'hoverMotif', name: 'Custom' },
      { do: 'leaveDropdown' },
      { do: 'openDropdown' },
      { do: 'pickMotif', name: 'Star' },
      { do: 'openDropdown' },
      { do: 'pickMotif', name: 'Custom' },
    ],
  },
  {
    // When the list closes, the app draws the new motif with the old sliders before it replaces them. If that
    // throws, the list never changes the sliders again until the page is reloaded.
    about:
      'picking a motif that cannot be drawn with the sliders of the previous one breaks the list of motifs',
    start: { tiles: [{ sides: 4 }] },
    steps: [
      ...quietly({ do: 'place', tile: 0 }, OPEN, { do: 'openDropdown' }),
      { do: 'pickMotif', name: 'Rosette' },
      ...quietly({ do: 'openDropdown' }),
      { do: 'pickMotif', name: 'Extended Rosette' },
      ...quietly({ do: 'openDropdown' }),
      { do: 'pickMotif', name: 'Hankin' },
      { do: 'close' },
      OPEN,
      ...quietly({ do: 'openDropdown' }),
      { do: 'pickMotif', name: 'Hankin' },
      { do: 'confirm' },
    ],
  },
  {
    about: 'picking a Star with the mouse while Hankin has an offset, which is not a whole depth',
    start: { tiles: [{ sides: 7 }] },
    steps: [
      ...quietly(OPEN, { do: 'openDropdown' }, { do: 'pickMotif', name: 'Hankin' }),
      { do: 'slider', which: 2, value: 0.2 },
      ...quietly({ do: 'openDropdown' }),
      { do: 'pickMotif', name: 'Star' },
    ],
  },
  {
    about: 'adding, selecting and deleting templates',
    start: { tiles: [{ sides: 8 }] },
    steps: [
      ...quietly(OPEN, CUSTOM),
      { do: 'addTemplate' },
      { do: 'addTemplate' },
      { do: 'clickTemplate', template: 1, ctrl: false },
      { do: 'edgeList', text: '[[1,3]]' },
      { do: 'drag', template: 2, point: 0, by: [10, 10] },
      { do: 'edgeList', text: '[[2,5]]' },
      { do: 'selectTemplate', template: 1 },
      { do: 'deleteTemplates' },
      { do: 'deleteTemplates' },
      { do: 'deleteTemplates' },
      { do: 'controlPoints', value: 3 },
      { do: 'confirm' },
      OPEN,
      { do: 'addTemplate' },
      { do: 'controlPoints', value: 2 },
    ],
  },
  {
    // The list's change event selects only the first of the selected templates again.
    about: 'selecting several templates with the mouse leaves one selected',
    start: { tiles: [{ sides: 6 }] },
    steps: [
      ...quietly(OPEN, CUSTOM, { do: 'addTemplate' }),
      { do: 'clickTemplate', template: 1, ctrl: true },
      { do: 'clickTemplate', template: 1, ctrl: false },
      { do: 'clickTemplate', template: 0, ctrl: true },
    ],
  },
  {
    about: 'what the generator does when several templates are selected, which the dialog does not allow',
    start: { tiles: [{ sides: 6 }] },
    steps: [
      ...quietly(
        OPEN,
        CUSTOM,
        { do: 'drag', template: 0, point: 0, by: [10, 15] },
        { do: 'addTemplate' },
        { do: 'forceSelection', templates: [0, 1] },
      ),
      { do: 'symmetry', value: 'noMirror' },
      { do: 'controlPoints', value: 3 },
      { do: 'startOffset', value: 0.1 },
      { do: 'edgeRule', interval: '2', start: '1', span: '2' },
      { do: 'controlPoints', value: 1 },
      { do: 'deleteTemplates' },
    ],
  },
  {
    about: 'where new control points go',
    start: { tiles: [{ sides: 12 }] },
    steps: [
      ...quietly(OPEN, CUSTOM),
      { do: 'controlPoints', value: 3 },
      { do: 'drag', template: 0, point: 2, by: [20, 5] },
      { do: 'controlPoints', value: 2 },
      { do: 'controlPoints', value: 5 },
      { do: 'controlPoints', value: 0 },
      { do: 'controlPoints', value: 1 },
      { do: 'controlPoints', value: 2 },
    ],
  },
  {
    // The offset sliders redraw the tile while the other fields still hold the previous template's values.
    about: 'selecting a template with another offset gives it the control points of the previous one',
    start: { tiles: [{ sides: 12 }] },
    steps: [
      ...quietly(OPEN, CUSTOM),
      { do: 'controlPoints', value: 3 },
      { do: 'startOffset', value: 0.2 },
      { do: 'addTemplate' },
      { do: 'selectTemplate', template: 1 },
      { do: 'controlPoints', value: 1 },
      { do: 'selectTemplate', template: 0 },
    ],
  },
  {
    about: "opening a Custom tile leaves the control point slider at the previous tile's value",
    start: { tiles: [{ sides: 12 }, { sides: 8 }] },
    steps: [
      ...quietly({ do: 'open', tile: 1 }, CUSTOM),
      { do: 'confirm' },
      ...quietly(OPEN, CUSTOM, { do: 'controlPoints', value: 3 }, { do: 'startOffset', value: 0.2 }),
      { do: 'confirm' },
      { do: 'open', tile: 1 },
      { do: 'symmetry', value: 'mirrorNoCrop' },
    ],
  },
  {
    about: 'Confirm is off while a corner is outside the tile',
    start: { tiles: [{ sides: 6 }] },
    steps: [
      ...quietly({ do: 'place', tile: 0 }, { do: 'place', tile: 0 }, OPEN, CUSTOM),
      { do: 'drag', template: 0, point: 0, by: [-60, 0] },
      { do: 'symmetry', value: 'mirrorNoCrop' },
      { do: 'confirm' },
      { do: 'drag', template: 0, point: 0, by: [30, 0] },
      { do: 'drag', template: 0, point: 0, by: [24, 0] },
      { do: 'drag', template: 0, point: 0, by: [24, 0] },
      { do: 'confirm' },
    ],
  },
  {
    about: 'a strand may leave a concave tile between its corners',
    start: { tiles: [CONCAVE_HEXAGON] },
    steps: [
      ...quietly(OPEN, CUSTOM, { do: 'controlPoints', value: 0 }),
      { do: 'edgeList', text: '[[2,3]]' },
      { do: 'confirm' },
    ],
  },
  {
    about: 'Confirm updates every copy on the canvas',
    start: { design: 'starter/848' },
    steps: [
      { do: 'open', tile: 1 },
      { do: 'slider', which: 1, value: 60 },
      { do: 'confirm' },
      ...quietly({ do: 'open', tile: 1 }, CUSTOM),
      { do: 'edgeRule', interval: '2', start: '0', span: '3' },
      { do: 'confirm' },
      { do: 'open', tile: 0 },
      { do: 'close' },
    ],
  },
  {
    about:
      'opening shows the strands in the file, and Confirm keeps them in the palette but not on the canvas',
    start: { design: 'starter/girih' },
    steps: [
      { do: 'open', tile: 2 },
      { do: 'confirm' },
      { do: 'open', tile: 2 },
      { do: 'slider', which: 1, value: 54.1 },
      { do: 'slider', which: 1, value: 54 },
      { do: 'confirm' },
    ],
  },
  {
    // The same leftover slider value, but here the unwanted points are outside the tile.
    about: 'opening a Custom tile after another can turn Confirm off although nothing shown is outside',
    start: { design: 'gallery/estuary' },
    steps: [
      { do: 'open', tile: 3 },
      { do: 'open', tile: 2 },
      { do: 'open', tile: 3 },
    ],
  },
  {
    about: 'an edge rule in the file that does not match its stored edges is applied on the first change',
    start: { design: 'gallery/strata' },
    steps: [
      { do: 'open', tile: 6 },
      { do: 'edgeRule', interval: '1', start: '1', span: '1' },
    ],
  },
  {
    // Closing the list of motifs puts the edited tile in the place of the palette tile the editor opens on.
    about: 'Close forgets the changes, unless the list of motifs was opened after making them',
    start: { tiles: [{ sides: 6 }] },
    steps: [
      ...quietly(OPEN, CUSTOM),
      { do: 'confirm' },
      ...quietly(OPEN),
      { do: 'drag', template: 0, point: 0, by: [10, 15] },
      { do: 'close' },
      OPEN,
      { do: 'drag', template: 0, point: 0, by: [10, 15] },
      { do: 'openDropdown' },
      { do: 'leaveDropdown' },
      { do: 'close' },
      OPEN,
    ],
  },
  {
    about: 'dragging a control point with the mouse',
    start: { tiles: [{ sides: 8 }] },
    steps: [...quietly(OPEN, CUSTOM), { do: 'mouseDrag', template: 0, point: 0, by: [12, 9] }],
  },
];

const scenario: Scenario = async (session) => {
  const sessions = [];
  for (const { about, start, steps } of SESSIONS) {
    const app = await openEditorPage(session, start);
    // A design from the corpus is input enough by its name.
    const input = 'design' in start ? {} : await recordPalette(app);
    sessions.push({ about, start, ...input, steps: await recordSteps(app, steps) });
    await app.close();
  }
  return sessions;
};

export default scenario;
