import { corpusText, type LegacyApp, type Session } from '../harness.ts';
import type { Scenario } from '../scenario.ts';

/** Loaded first, to see what is left of it when the next file is refused. */
const LOADED_FIRST = 'starter/squares';
/** The files are variants of this one. */
const DESIGN = 'starter/hexagons';

interface FileCase {
  readonly name: string;
  readonly text: string;
}

/** The design with its version number replaced, or removed. */
function withVersion(version: unknown): string {
  const file = JSON.parse(corpusText(DESIGN)) as Record<string, unknown>;
  file.version = version;
  return JSON.stringify(file);
}

function changed(change: (file: Record<string, unknown>) => void): string {
  const file = JSON.parse(corpusText(DESIGN)) as Record<string, unknown>;
  change(file);
  return JSON.stringify(file);
}

const EMPTY_DESIGN = {
  version: 0.3,
  canvasTransform: [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  palette: [],
  polylist: [],
};

const FILES: readonly FileCase[] = [
  { name: 'version 0.1', text: withVersion(0.1) },
  { name: 'no version', text: withVersion(undefined) },
  { name: 'version 0.4, newer than the app', text: withVersion(0.4) },
  { name: 'version as a string', text: withVersion('0.3') },
  { name: 'version is not a number', text: withVersion('beta') },
  { name: 'not JSON', text: 'hello' },
  { name: 'cut off in the middle', text: corpusText(DESIGN).slice(0, 200) },
  { name: 'empty file', text: '' },
  { name: 'an empty array', text: '[]' },
  { name: 'an empty object', text: '{}' },
  { name: 'null', text: 'null' },
  { name: 'a number', text: '42' },
  { name: 'only a version', text: '{"version":0.3}' },
  { name: 'no canvasTransform', text: changed((file) => delete file.canvasTransform) },
  { name: 'no palette', text: changed((file) => delete file.palette) },
  { name: 'no polylist', text: changed((file) => delete file.polylist) },
  {
    name: 'a tile without a definition',
    text: changed((file) => {
      file.palette = [];
    }),
  },
  { name: 'nothing but the required keys, all empty', text: JSON.stringify(EMPTY_DESIGN) },
];

const PAGE_HELPERS = `
  /** A file that fails half way leaves parts of the state broken, so each part is read on its own. */
  const read = (f) => {
    try {
      return f();
    } catch (e) {
      return { unreadable: e.message };
    }
  };
  window.driver = {
    state: () => ({
      alert: read(() => {
        const body = document.querySelector('.bootbox .bootbox-body');
        return body ? body.textContent : null;
      }),
      loadingOverlayShown: d3.select('.loading-overlay').classed('in'),
      filename: currentFilename,
      canvasTransform: read(() => recorder.affine(assembleCanvas.datum().transform)),
      palette: read(() => recorder.list(assembleSVGDrawer.palettePolygons, (t) => t.polygonID)),
      paletteTilesShown: assemblePaletteContainer.selectAll('g.tile')[0].length,
      groups: read(() => recorder.list(polylist, (g) => ({
        polygonIDs: recorder.list(g.tiles, (t) => t.polygonID),
        joins: recorder.joins(g).length,
      }))),
      canvasTilesShown: assembleCanvas.selectAll('g.tile')[0].length,
    }),
    openStripView: () => {
      stripViewClick();
      return stripView.classed('active');
    },
    stripCount: () => traceCanvas.selectAll('.strip')[0].length,
  };
`;

/** Picks a file in the Open dialog and waits until the app has dealt with it. */
async function openFile(app: LegacyApp, name: string, text: string): Promise<void> {
  await app.run(`
    window.fileRead = false;
    const readAsText = FileReader.prototype.readAsText;
    FileReader.prototype.readAsText = function (file) {
      FileReader.prototype.readAsText = readAsText;
      this.addEventListener('loadend', () => { window.fileRead = true; });
      return readAsText.call(this, file);
    };
  `);
  await app.page.setInputFiles('#loadFileInput', {
    name,
    mimeType: 'application/json',
    buffer: Buffer.from(text, 'utf8'),
  });
  await app.page.waitForFunction('window.fileRead');
}

async function recordFile(session: Session, { name, text }: FileCase): Promise<unknown> {
  const app = await session.open();
  await app.run(PAGE_HELPERS);
  await app.run('$("#newModal").modal("hide");');
  await openFile(app, 'first.slfm', corpusText(LOADED_FIRST));
  const before = await app.read<object>('driver.state()');
  await openFile(app, 'second.slfm', text);
  const after = await app.read<Record<string, unknown>>('driver.state()');
  const stripViewOpens = await app.read<boolean>('driver.openStripView()');
  const strips = await app.read<number>('driver.stripCount()');
  await app.close();
  return { name, text, before, after: { ...after, stripViewOpens, strips } };
}

/** A name in the address that can't be opened, for example app.html?template=nope. */
async function recordTemplate(session: Session, template: string): Promise<unknown> {
  const app = await session.open();
  const address = new URL(app.page.url());
  await app.page.goto(`${address.origin}${address.pathname}?template=${template}`);
  await app.page.waitForSelector('.bootbox .bootbox-body');
  const [alert, overlay, tiles] = await app.page.evaluate(() => [
    document.querySelector('.bootbox .bootbox-body')?.textContent,
    document.querySelector('.loading-overlay')?.classList.contains('in'),
    document.querySelectorAll('#assembleSvg .tile').length,
  ]);
  await app.close();
  return { template, alert, loadingOverlayShown: overlay, tilesShown: tiles };
}

const scenario: Scenario = async (session) => {
  const files = [];
  for (const file of FILES) files.push(await recordFile(session, file));
  const templates = [];
  for (const template of ['nope', 'not-a-name', '..%2Fstarter%2Fhexagons']) {
    templates.push(await recordTemplate(session, template));
  }
  return { loadedFirst: LOADED_FIRST, files, templates };
};

export default scenario;
