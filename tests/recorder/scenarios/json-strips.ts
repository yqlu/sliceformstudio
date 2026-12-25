import { readFileSync } from 'node:fs';
import type { LegacyApp } from '../harness.ts';
import type { Scenario } from '../scenario.ts';

/** From public/docs.jade, anchor jsonStripGen. */
const DOCS_EXAMPLE = '[[[10,20,30,40],[10,20,30,40]],[[15,25,35,45],[45,35,25,15]]]';

interface CutParameters {
  readonly stripHeight: number;
  readonly widthFactor: number;
  readonly interSpacing: number;
  readonly printWidth: number;
  readonly printHeight: number;
}

const DEFAULTS: CutParameters = {
  stripHeight: 15,
  widthFactor: 1.2,
  interSpacing: 15,
  printWidth: 2880,
  printHeight: 1620,
};

const TEMPLATE_CASES: readonly { name: string; json: string; parameters: CutParameters }[] = [
  { name: 'docs example', json: DOCS_EXAMPLE, parameters: DEFAULTS },
  {
    name: 'docs example, every parameter changed',
    json: DOCS_EXAMPLE,
    parameters: { stripHeight: 20, widthFactor: 2.5, interSpacing: 4, printWidth: 1500, printHeight: 800 },
  },
  {
    name: 'docs example, no spacing and a sheet smaller than the strips',
    json: DOCS_EXAMPLE,
    parameters: { stripHeight: 10, widthFactor: 1, interSpacing: 0, printWidth: 100, printHeight: 10 },
  },
  { name: 'one space', json: '[[[25]]]', parameters: DEFAULTS },
  {
    name: 'segments of one space only, then slits only',
    json: '[[[10],[20],[30]],[[10,20,30]]]',
    parameters: DEFAULTS,
  },
  { name: 'a negative and a zero space are accepted', json: '[[[10,-4,0,12.5]]]', parameters: DEFAULTS },
];

const VALIDATION_INPUTS: readonly string[] = [
  DOCS_EXAMPLE,
  '[[[1]]]',
  '[[[1,2],[3]],[[4]]]',
  '[[[0]]]',
  '[[[-5]]]',
  '[[[1e999]]]',
  '[]',
  '[[]]',
  '[[[]]]',
  '[[[1]],[]]',
  '[[[1],[]]]',
  '[1,2,3]',
  '[[1,2,3]]',
  '[[["1"]]]',
  '[[[null]]]',
  '[[[1,[2]]]]',
  '[[[1,true]]]',
  '{"0":[[1]],"length":1}',
  'null',
  '5',
  '"[[[1]]]"',
];

const REJECTED_BY_THE_BUTTON: readonly string[] = ['[[1,2,3]]', '[]', '[[[1,2]]', ''];

/** Defines window.driver, with what the download dialog shows and the lines in an SVG file. */
export const PAGE_HELPERS = `
  const click = (selector) => document.querySelector(selector)
    .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
  const CUT_KINDS = { '#000000': 'slit', '#ff0000': 'crease', '#0000ff': 'outline' };
  const linesOf = (root) => recorder.list(root.querySelectorAll('line'), (line) => {
    const colour = tinycolor(/stroke:\\s*([^;]+)/.exec(line.getAttribute('style'))[1]).toHexString();
    const at = recorder.list(['x1', 'y1', 'x2', 'y2'], (name) => recorder.round(Number(line.getAttribute(name))));
    return [CUT_KINDS[colour], ...at];
  });
  window.driver = {
    generate: (json) => {
      $('#customStripJson').val(json);
      click('#generateCustomStripBtn');
    },
    setParameters: (p) => {
      stripHeight.setValue(p.stripHeight);
      widthFactor.setValue(p.widthFactor);
      interSpacing.setValue(p.interSpacing);
      printWidth.setValue(p.printWidth);
      printHeight.setValue(p.printHeight);
    },
    download: () => click('#downloadStripConfirm'),
    /** The preview also draws axes and the sheet, which are not lines inside its canvas. */
    preview: () => linesOf(document.querySelector('#stripCutSvg svg .canvas')),
    linesOfText: (svg) => linesOf(new DOMParser().parseFromString(svg, 'image/svg+xml')),
    labels: () => {
      const out = {};
      recorder.list(['stripHeight', 'widthFactor', 'interSpacing', 'printWidth', 'printHeight'], (id) => {
        const slider = $('#' + id);
        const shown = slider.prevAll('.sliderDisplay').first().find('.sliderLabel').text();
        out[id] = { label: shown, tooltip: slider.prevAll('.slider').first().find('.tooltip-main .tooltip-inner').html().split('<br>') };
      });
      return out;
    },
    alert: () => {
      const body = document.querySelector('.bootbox .bootbox-body');
      return body ? body.textContent : null;
    },
  };
`;

async function generate(app: LegacyApp, { name, json, parameters }: (typeof TEMPLATE_CASES)[number]) {
  await app.run('driver.generate(args);', json);
  await app.run('driver.setParameters(args);', parameters);
  const filename = await app.read<string>("$('#stripFilename').val()");
  const settings = await app.read<object>('getStripParameters()');
  const preview = await app.read<unknown>('driver.preview()');
  const labels = await app.read<unknown>('driver.labels()');
  const waiting = app.page.waitForEvent('download');
  await app.run('driver.download();');
  const download = await waiting;
  const svg = readFileSync(await download.path(), 'utf8');
  const lines = await app.read<unknown>(`driver.linesOfText(${JSON.stringify(svg)})`);
  return {
    name,
    json,
    parameters: settings,
    labels,
    filename,
    downloadedAs: download.suggestedFilename(),
    svgStart: svg.slice(0, svg.indexOf('<line')),
    lines,
    previewSameLines: JSON.stringify(preview) === JSON.stringify(lines),
  };
}

const scenario: Scenario = async (session) => {
  const app = await session.open();
  await app.run(PAGE_HELPERS);
  await app.run('$("#newModal").modal("hide"); $("#jsonStripGenSwitch").bootstrapSwitch("state", true);');
  const stripViewOpened = await app.read<boolean>("stripView.classed('active')");

  const templates = [];
  for (const input of TEMPLATE_CASES) templates.push(await generate(app, input));

  const validateStripFormat = [];
  for (const json of VALIDATION_INPUTS) {
    const valid = await app.read<boolean>(`validateStripFormat(JSON.parse(${JSON.stringify(json)}))`);
    validateStripFormat.push({ json, valid });
  }
  await app.close();

  const rejected = [];
  for (const json of REJECTED_BY_THE_BUTTON) {
    const page = await session.open();
    await page.run(PAGE_HELPERS);
    await page.run('driver.generate(args);', json);
    rejected.push({
      json,
      alert: await page.read('driver.alert()'),
      uncaught: page.messages.filter((text) => text.startsWith('uncaught')),
      stripSvgInput: await page.read('stripSvgInput'),
    });
    await page.close();
  }
  return { switchOpensStripView: stripViewOpened, templates, validateStripFormat, rejected };
};

export default scenario;
