// Which strip has which colour after a painted design was edited and traced again.

import type { Session } from '../harness.ts';
import { PaintSession } from './paint.ts';

const RED = '#f44336';
const BLUE = '#2196f3';
const GREEN = '#4caf50';
const AMBER = '#ffc107';

/**
 * Octagons and squares. A greater depth on the octagons cuts every strip that ran through several squares.
 * Strips that only crossed octagons lose their colour, because all their strands were replaced.
 */
async function split(session: Session) {
  const painter = await PaintSession.open(session, 'starter/848');
  await painter.openStripView();
  await painter.paint(BLUE, [
    [0, 3],
    [0, 14],
  ]);
  await painter.paint(RED, [[0, 1]]);
  await painter.paint(GREEN, [
    [0, 0],
    [0, 8],
  ]);
  await painter.paint(AMBER, [[0, 5]]);
  await painter.openTileView();
  await painter.editMotif(5, { param2: 3 });
  await painter.openStripView();
  return painter.finish();
}

/**
 * Hexagons, squares and triangles. A lower depth on the hexagons joins pieces of different strips. The colour
 * that comes first in the sidebar wins: new strip 6 is made of old strips 6 (blue), 8 (red) and 9.
 */
async function merge(session: Session) {
  const painter = await PaintSession.open(session, 'starter/6434');
  await painter.openStripView();
  await painter.paint(RED, [[0, 8]]);
  await painter.paint(BLUE, [
    [0, 6],
    [0, 1],
  ]);
  await painter.paint(GREEN, [
    [0, 0],
    [0, 5],
    [0, 15],
  ]);
  await painter.paint(AMBER, [
    [0, 12],
    [0, 14],
    [0, 21],
  ]);
  await painter.openTileView();
  await painter.editMotif(3, { param2: 1 });
  await painter.openStripView();
  return painter.finish();
}

/** The strips stay the same but get other numbers, because a new Hankin motif comes in another order. */
async function renumber(session: Session) {
  const painter = await PaintSession.open(session, 'starter/57');
  await painter.openStripView();
  await painter.paint(RED, [
    [0, 0],
    [0, 11],
  ]);
  await painter.paint(BLUE, [
    [0, 1],
    [0, 13],
    [0, 19],
  ]);
  await painter.openTileView();
  await painter.editMotif(5, { param1: 60 });
  await painter.openStripView();
  return painter.finish();
}

async function changeMotif(session: Session) {
  const painter = await PaintSession.open(session, 'starter/6434');
  await painter.openStripView();
  await painter.paint(RED, [
    [0, 0],
    [0, 7],
  ]);
  await painter.paint(BLUE, [[0, 11]]);
  await painter.openTileView();
  await painter.editMotif(3, { motif: 'Rosette' });
  await painter.openStripView();
  return painter.finish();
}

/** Confirming the editor replaces the strands of every copy even if nothing was changed. */
async function confirmWithoutChanges(session: Session) {
  const painter = await PaintSession.open(session, 'starter/848');
  await painter.openStripView();
  await painter.paint(RED, [
    [0, 0],
    [0, 1],
    [0, 2],
    [0, 3],
  ]);
  await painter.openTileView();
  await painter.editMotif(5, {});
  await painter.openStripView();
  await painter.openTileView();
  await painter.editMotif(4, {});
  await painter.openStripView();
  return painter.finish();
}

/**
 * Colours are only looked up again when strip view opens. An edit that is undone before that changes nothing,
 * an edit that is undone after that has already mixed the colours.
 */
async function editTwice(session: Session) {
  const painter = await PaintSession.open(session, 'starter/848');
  await painter.openStripView();
  await painter.paint(RED, [
    [0, 1],
    [0, 3],
  ]);
  await painter.paint(BLUE, [[0, 8]]);
  await painter.openTileView();
  await painter.editMotif(5, { param2: 1 });
  await painter.editMotif(5, { param2: 2 });
  await painter.openStripView();
  await painter.openTileView();
  await painter.editMotif(5, { param2: 1 });
  await painter.openStripView();
  await painter.openTileView();
  await painter.editMotif(5, { param2: 2 });
  await painter.openStripView();
  return painter.finish();
}

/** Saving in tile view after an edit writes null for every strand that is gone. */
async function saveBeforeRetracing(session: Session) {
  const painter = await PaintSession.open(session, 'starter/848');
  await painter.openStripView();
  await painter.paint(RED, [
    [0, 0],
    [0, 3],
  ]);
  await painter.paint(BLUE, [
    [0, 1],
    [0, 8],
  ]);
  await painter.openTileView();
  await painter.editMotif(5, { param2: 1 });
  await painter.save();
  await painter.reopen();
  await painter.openStripView();
  return painter.finish();
}

async function editAfterReopening(session: Session) {
  const painter = await PaintSession.open(session, 'starter/848');
  await painter.openStripView();
  await painter.paint(RED, [
    [0, 0],
    [0, 3],
  ]);
  await painter.paint(BLUE, [
    [0, 1],
    [0, 8],
  ]);
  await painter.save();
  await painter.reopen();
  await painter.editMotif(5, { param2: 1 });
  await painter.openStripView();
  return painter.finish();
}

export default async function paintEdit(session: Session): Promise<unknown> {
  return {
    split: await split(session),
    merge: await merge(session),
    renumber: await renumber(session),
    changeMotif: await changeMotif(session),
    confirmWithoutChanges: await confirmWithoutChanges(session),
    editTwice: await editTwice(session),
    saveBeforeRetracing: await saveBeforeRetracing(session),
    editAfterReopening: await editAfterReopening(session),
  };
}
