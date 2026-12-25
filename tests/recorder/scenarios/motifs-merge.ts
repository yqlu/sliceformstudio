// Opening strip view takes out the corners of placed strands that turn by less than 4 degrees. The bundled
// designs only have strands with one such corner, so this covers the limit itself, several corners on one
// strand, and two ways in which the legacy app keeps a corner it should take out.
import type { LegacyApp } from '../harness.ts';
import type { Scenario } from '../scenario.ts';
import { type Action, openEditorPage, quietly, recordPalette, recordSteps } from './pattern-editor.ts';

type Point = readonly [x: number, y: number];

interface MergeCase {
  about: string;
  /** [start edge, end edge]. Edge 1 of the square is on the left and edge 3 on the right. */
  edges: readonly [number, number];
  corners: readonly Point[];
  /** Moves both ends along their edges. */
  offsets?: readonly [start: number, end: number];
  /** Adds a straight strand from the top to the bottom, through the origin. */
  crossed?: boolean;
}

const RIGHT = [1, 3] as const;
const LEFT = [3, 1] as const;

/** The square is 50 px wide and centred on the origin, so a strand runs from x = -25 to x = 25. */
const CASES: MergeCase[] = [
  { about: 'a turn of 3.9 degrees goes', edges: RIGHT, corners: [[0, 0.85]] },
  { about: 'a turn of 4.1 degrees stays', edges: RIGHT, corners: [[0, 0.9]] },
  {
    // The app subtracts the directions of the two segments, here 178 and -178 degrees.
    about: 'a turn of 3.9 degrees stays if the strand runs in the direction of -x',
    edges: LEFT,
    corners: [[0, 0.85]],
  },
  {
    about: 'in the direction of -x it goes if both segments are on the same side of the x axis',
    edges: LEFT,
    corners: [[0, 0.85]],
    offsets: [0.1, 0.1],
  },
  {
    about: 'three turns of 3 degrees the same way all go, although the strand turns by 9 degrees',
    edges: RIGHT,
    corners: [
      [-12, 1.0231],
      [0, 1.3373],
      [12, 1.0231],
    ],
  },
  {
    about: 'of turns of 3, 10 and 3 degrees only the middle one stays',
    edges: RIGHT,
    corners: [
      [-12, 1.827],
      [0, 2.8769],
      [12, 1.827],
    ],
  },
  {
    about: 'a corner within 1 px of one that goes, goes too, whatever its turn',
    edges: RIGHT,
    corners: [
      [0, 0.3],
      [0.9, 0.35],
      [12, 8],
    ],
  },
  {
    // Crossings within 1% of the end of a segment don't count, so there is none before.
    about: 'a crossing appears where two strands met in the corner',
    edges: RIGHT,
    corners: [[0, 0.5]],
    crossed: true,
  },
];

/** The first control point of a template starts at (-20, 10), each new one 10 px left of and below the last. */
function draw({ edges, corners, offsets, crossed }: MergeCase): Action[] {
  const actions: Action[] = [
    { do: 'symmetry', value: 'noMirror' },
    { do: 'edgeList', text: JSON.stringify([edges]) },
  ];
  let at: Point = [-20, 10];
  for (const [point, [x, y]] of corners.entries()) {
    if (point > 0) {
      actions.push({ do: 'controlPoints', value: point + 1 });
      at = [at[0] - 10, at[1] + 10];
    }
    actions.push({ do: 'drag', template: 0, point, by: [x - at[0], y - at[1]] });
    at = [x, y];
  }
  if (offsets) actions.push({ do: 'startOffset', value: offsets[0] }, { do: 'endOffset', value: offsets[1] });
  if (crossed) {
    actions.push(
      { do: 'addTemplate' },
      { do: 'selectTemplate', template: 1 },
      { do: 'controlPoints', value: 0 },
      { do: 'edgeList', text: '[[2,0]]' },
    );
  }
  return actions;
}

/** The strands of the first copy of a tile before and after opening strip view, and the strips. */
async function openStrips(app: LegacyApp, tile: string) {
  const strands = `recorder.list(${tile}.patterns, recorder.strand)`;
  const palette = 'recorder.list(recorder.palette(), (t) => t.stored)';
  const before = await app.read<object[]>(strands);
  const paletteBefore = JSON.stringify(await app.read(palette));
  await app.openStripView();
  const after = await app.read<object[]>(strands);
  if (JSON.stringify(await app.read(palette)) !== paletteBefore)
    throw new Error('The palette changed as well');
  return { before, after };
}

const scenario: Scenario = async (session) => {
  const drawn = [];
  for (const example of CASES) {
    const app = await openEditorPage(session, { tiles: [{ sides: 4 }] });
    const input = await recordPalette(app);
    const steps = await recordSteps(
      app,
      quietly(
        { do: 'place', tile: 0 },
        { do: 'open', tile: 0 },
        { do: 'motif', name: 'Custom' },
        ...draw(example),
        { do: 'confirm' },
      ),
    );
    const strands = await openStrips(app, 'polylist[0].tiles[0]');
    const { groups } = await app.read<{ groups: object[][] }>('recorder.traced()');
    drawn.push({ about: example.about, ...input, steps, ...strands, strips: groups[0] });
    await app.close();
  }

  // The app looks for the corners in the palette tile and takes them out of the strands with the same numbers.
  const reordered = [];
  const design = 'gallery/girih_i';
  for (const steps of [[], quietly({ do: 'open', tile: 3 }, { do: 'confirm' })]) {
    const app = await openEditorPage(session, { design });
    const polygonID = await app.read<number>('assembleSVGDrawer.palettePolygons[3].polygonID');
    const recorded = await recordSteps(app, steps);
    const tile = `_.find(_.flatten(_.pluck(polylist, 'tiles')), (t) => t.polygonID === ${polygonID})`;
    reordered.push({
      about:
        steps.length === 0
          ? 'as loaded, nearly straight corners go'
          : 'after Confirm the copies list their strands in another order than the palette, so the corners stay',
      design,
      polygonID,
      steps: recorded,
      ...(await openStrips(app, tile)),
    });
    await app.close();
  }
  return { drawn, reordered };
};

export default scenario;
