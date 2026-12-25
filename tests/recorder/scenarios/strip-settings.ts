// Changing the strip width and the extension while strip view is open, and downloading the strips of one colour.

import { readFileSync } from 'node:fs';
import type { Session } from '../harness.ts';
import { PAGE_HELPERS } from './json-strips.ts';
import { PaintSession, type Step } from './paint.ts';

const SLIDERS = { thickness: 'thicknessSlider', extension: 'extensionSlider' } as const;

/**
 * `lengths` is one list per group, as in recordings/designs, and `outlines` as in recordings/outlines.
 * The app works out `longestStrip` and `shortestSegment` when it traces, and not again when a slider moves.
 */
const STRIPS = `{
  settings: recorder.settings(),
  lengths: recorder.list(traceCanvas.selectAll('g.group')[0], (node) =>
    recorder.list(node.__data__.strips, (strip) =>
      recorder.list(strip.stripData, (segment) => recorder.list(segment, (x) => recorder.round(x))))),
  longestStrip: recorder.round(longestStrip),
  shortestSegment: recorder.round(shortestSegment),
  outlines: recorder.outlines(),
}`;

async function openStripView(painter: PaintSession): Promise<void> {
  await painter.openStripView();
  await record(painter, { kind: 'lookAtStrips' });
}

async function record(painter: PaintSession, action: Step['do']): Promise<void> {
  painter.steps.push({ do: action, after: await painter.app.read(STRIPS) });
}

/** The extension is typed in px of the cut strip: 60 * the value that is stored, at the default width factor. */
async function type(painter: PaintSession, setting: keyof typeof SLIDERS, text: string): Promise<void> {
  await painter.app.run(`${SLIDERS[setting]}.sliderText.val(args).trigger('blur');`, text);
  await record(painter, { kind: 'typeSetting', setting, text });
}

/** `at` is the colour's place in the sidebar. */
async function download(painter: PaintSession, at: number): Promise<void> {
  const { app } = painter;
  await app.run(PAGE_HELPERS);
  await app.page.locator('.color-slot').nth(at).locator('a.btn').click();
  await app.page.waitForFunction('$("#downloadStripModal").hasClass("in")');
  const labels = await app.read('driver.labels()');
  const waiting = app.page.waitForEvent('download');
  await app.page.locator('#downloadStripConfirm').click();
  const file = await waiting;
  await app.page.waitForFunction('$(".modal-backdrop").length === 0');
  const svg = readFileSync(await file.path(), 'utf8');
  painter.steps.push({
    do: { kind: 'downloadColor', at },
    after: {
      filename: file.suggestedFilename(),
      parameters: await app.read('getStripParameters()'),
      labels,
      lines: await app.read(`driver.linesOfText(${JSON.stringify(svg)})`),
    },
  });
}

/** Cropped, with a loop, and with strips that have an extension at both ends, at one end or at neither. */
async function movingSliders(session: Session) {
  const painter = await PaintSession.open(session, 'gallery/foliage');
  await openStripView(painter);
  await type(painter, 'thickness', '9');
  await type(painter, 'extension', '40');
  await type(painter, 'extension', '0');
  await type(painter, 'thickness', '0');
  return painter.finish();
}

/** Without an extension, a traced strip still has a space of length 0 at each end that crosses another. */
async function tracingWithoutExtension(session: Session) {
  const painter = await PaintSession.open(session, 'starter/hexagons');
  await openStripView(painter);
  await type(painter, 'extension', '0');
  await painter.openTileView();
  await painter.copyGroup(0);
  await openStripView(painter);
  await type(painter, 'extension', '18');
  return painter.finish();
}

async function downloading(session: Session) {
  const painter = await PaintSession.open(session, 'starter/4612');
  await painter.openStripView();
  await painter.paint('#f44336', [
    [0, 12],
    [0, 3],
  ]);
  await painter.paint('#12ab9f', [[0, 7]]);
  await painter.drag([0, 1], [1, 0]);
  await download(painter, 1);
  await type(painter, 'extension', '48');
  await download(painter, 0);
  return painter.finish();
}

export default async function stripSettings(session: Session): Promise<unknown> {
  return {
    movingSliders: await movingSliders(session),
    tracingWithoutExtension: await tracingWithoutExtension(session),
    downloading: await downloading(session),
  };
}
