// Colours of strips whose groups are split, joined, copied and deleted.

import type { Session } from '../harness.ts';
import { PaintSession } from './paint.ts';

const RED = '#f44336';
const BLUE = '#2196f3';
const GREEN = '#4caf50';
const AMBER = '#ffc107';
const PINK = '#e91e63';

/**
 * Breaks one hexagon off, repaints some of the strip pieces and joins it again. Red was used before blue and
 * amber before pink, so those two decide the colours of the strips that were put back together.
 */
async function breakAndJoin(session: Session) {
  const painter = await PaintSession.open(session, 'starter/hexagons');
  await painter.openStripView();
  await painter.paint(RED, [[0, 1]]);
  await painter.paint(BLUE, [[0, 0]]);
  await painter.paint(GREEN, [
    [0, 14],
    [0, 5],
  ]);
  await painter.paint(AMBER, [[0, 9]]);
  await painter.openTileView();
  await painter.breakEdge([0, 0, 0]);
  await painter.openStripView();
  await painter.paint(RED, [[0, 4]]);
  await painter.paint(PINK, [[0, 1]]);
  await painter.openTileView();
  await painter.joinEdges([0, 0, 4], [1, 0, 0]);
  await painter.openStripView();
  return painter.finish();
}

async function copyAndDelete(session: Session) {
  const painter = await PaintSession.open(session, 'starter/hexagons');
  await painter.openStripView();
  await painter.paint(RED, [
    [0, 1],
    [0, 6],
  ]);
  await painter.openTileView();
  await painter.copyGroup(0);
  await painter.openStripView();
  await painter.paint(BLUE, [
    [1, 3],
    [0, 8],
    [1, 1],
  ]);
  await painter.openTileView();
  await painter.deleteGroup(0);
  await painter.save();
  await painter.openStripView();
  await painter.reopen();
  await painter.openStripView();
  return painter.finish();
}

export default async function paintGroups(session: Session): Promise<unknown> {
  return {
    breakAndJoin: await breakAndJoin(session),
    copyAndDelete: await copyAndDelete(session),
  };
}
