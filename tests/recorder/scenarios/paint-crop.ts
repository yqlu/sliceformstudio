// Colours in cropped designs. Files name strands by their number before cropping.

import type { Session } from '../harness.ts';
import { type CropPointRef, PaintSession } from './paint.ts';

const RED = '#f44336';
const BLUE = '#2196f3';
const GREEN = '#4caf50';
const AMBER = '#ffc107';

const vertex = (tile: number, index: number): CropPointRef => ({ kind: 'vertex', group: 0, tile, index });

async function saveAndReopen(session: Session) {
  const painter = await PaintSession.open(session, 'gallery/foliage');
  await painter.openStripView();
  await painter.paint(RED, [
    [0, 0],
    [0, 12],
    [0, 30],
  ]);
  await painter.paint(BLUE, [
    [0, 7],
    [0, 21],
  ]);
  await painter.paint('#12ab9f', [
    [0, 25],
    [0, 3],
    [0, 17],
  ]);
  await painter.save();
  await painter.reopen();
  await painter.openStripView();
  return painter.finish();
}

/** Strips that are cropped away completely lose their colour for good. The others get it back on every piece. */
async function cropAndUncrop(session: Session) {
  const painter = await PaintSession.open(session, 'starter/848');
  await painter.openStripView();
  await painter.paint(RED, [
    [0, 3],
    [0, 18],
  ]);
  await painter.paint(BLUE, [
    [0, 1],
    [0, 0],
    [0, 12],
  ]);
  await painter.paint(GREEN, [
    [0, 6],
    [0, 17],
    [0, 13],
  ]);
  await painter.openTileView();
  await painter.clickCropPoints([vertex(12, 0), vertex(10, 3), vertex(0, 6), vertex(4, 3)]);
  await painter.openStripView();
  await painter.openTileView();
  // the right half
  await painter.clickCropPoints([vertex(12, 0), vertex(10, 3), vertex(9, 2), vertex(5, 1)]);
  await painter.openStripView();
  await painter.openTileView();
  await painter.resetCrop();
  await painter.openStripView();
  return painter.finish();
}

/**
 * The crop line cuts single strands into two pieces that belong to different strips. A strand only remembers the
 * last strip it was found in, so on the next trace a colour can move to another strip, or get lost.
 */
async function strandInTwoStrips(session: Session) {
  const painter = await PaintSession.open(session, 'starter/848');
  await painter.clickCropPoints([vertex(12, 0), vertex(10, 3), vertex(0, 6), vertex(4, 3)]);
  await painter.openStripView();
  await painter.paint(RED, [[0, 1]]);
  await painter.paint(BLUE, [[0, 16]]);
  await painter.save();
  await painter.reopen();
  await painter.openStripView();
  return painter.finish();
}

/** Here some strips are nothing but half of a strand. */
async function halfStrands(session: Session) {
  const painter = await PaintSession.open(session, 'starter/848');
  await painter.clickCropPoints([vertex(10, 2), vertex(10, 1), vertex(0, 0), vertex(0, 7)]);
  await painter.openStripView();
  await painter.paint(RED, [[0, 1]]);
  await painter.paint(BLUE, [[0, 3]]);
  await painter.paint(GREEN, [[0, 5]]);
  await painter.paint(AMBER, [
    [0, 10],
    [0, 12],
  ]);
  await painter.save();
  await painter.reopen();
  await painter.openStripView();
  return painter.finish();
}

export default async function paintCrop(session: Session): Promise<unknown> {
  return {
    saveAndReopen: await saveAndReopen(session),
    cropAndUncrop: await cropAndUncrop(session),
    strandInTwoStrips: await strandInTwoStrips(session),
    halfStrands: await halfStrands(session),
  };
}
