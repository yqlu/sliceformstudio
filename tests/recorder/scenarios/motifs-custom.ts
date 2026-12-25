// The Custom motif: edge mappings, symmetry, control points, offsets, several templates, and what goes
// wrong on tiles with unequal sides. The generator reads its input from the fields of the pattern editor,
// so every state has the fields next to the templates they were applied to.
import type { Scenario } from '../scenario.ts';
import {
  type Action,
  openEditorPage,
  quietly,
  recordPalette,
  recordSteps,
  type Step,
  type TileInput,
} from './pattern-editor.ts';

type Symmetry = Extract<Action, { do: 'symmetry' }>['value'];

const drag = (template: number, point: number, ...by: [number, number][]): Action[] =>
  by.map((step) => ({ do: 'drag', template, point, by: step }));
const edgeRule = (interval: string, start: string, span: string): Action => ({
  do: 'edgeRule',
  interval,
  start,
  span,
});
const edgeList = (text: string): Action => ({ do: 'edgeList', text });
const symmetry = (value: Symmetry): Action => ({ do: 'symmetry', value });

/** Every session starts on the first tile, with no motif. */
const START: Step[] = quietly({ do: 'open', tile: 0 }, { do: 'motif', name: 'Custom' });

/** Bends the line of control points on a 12-gon. It starts at (0, 93.3), the middle of edge 0. */
const TWO_POINTS: Step[] = quietly(
  { do: 'controlPoints', value: 2 },
  ...drag(0, 0, [2, 24], [0, 24]),
  ...drag(0, 1, [22, 10]),
);

const TRAPEZOID: TileInput = { lengths: '[2,1,1,1]', angles: '[60,120,120,60]' };

interface CustomSession {
  about: string;
  tiles: TileInput[];
  steps: Step[];
}

const SESSIONS: CustomSession[] = [
  {
    about: 'journal paper figures 7 and 8, and the same edge mappings in docs.jade',
    tiles: [{ sides: 12 }],
    steps: [
      ...START,
      ...TWO_POINTS,
      edgeRule('3', '0', '2'),
      symmetry('mirrorNoCrop'),
      symmetry('noMirror'),
      edgeRule('2', '0', '3'),
      symmetry('mirrorCrop'),
      symmetry('mirrorNoCrop'),
      edgeRule('1', '0', '2'),
      symmetry('noMirror'),
      symmetry('mirrorCrop'),
    ],
  },
  {
    about: '0 to 6 control points',
    tiles: [{ sides: 8 }],
    steps: [
      { do: 'open', tile: 0 },
      { do: 'motif', name: 'Custom' },
      ...[2, 3, 4, 5, 6].map((value): Action => ({ do: 'controlPoints', value })),
      ...quietly(
        ...drag(0, 0, [12, 24], [0, 20]),
        ...drag(0, 1, [-10, 24]),
        ...drag(0, 2, [22, -2]),
        ...drag(0, 3, [21, -45]),
        ...drag(0, 4, [24, -40], [18, 0]),
        ...drag(0, 5, [24, -58], [24, 0]),
      ),
      ...[6, 4, 2, 0].flatMap((value): Action[] => [
        ...(value === 6 ? [] : [{ do: 'controlPoints' as const, value }]),
        ...(value === 6 ? [symmetry('mirrorCrop')] : []),
        symmetry('mirrorNoCrop'),
        symmetry('noMirror'),
        { do: 'controlPoints', value: Math.max(value - 1, 0) },
        symmetry('mirrorNoCrop'),
        symmetry('mirrorCrop'),
      ]),
    ],
  },
  {
    about: 'flipped edges in docs.jade',
    tiles: [{ sides: 12 }],
    steps: [
      ...START,
      ...TWO_POINTS,
      edgeList('[[0,1],[3,2,true]]'),
      symmetry('noMirror'),
      edgeList('[[1,5],[4,0,true],[6,0],[9,5,true]]'),
      symmetry('mirrorCrop'),
      edgeList('[[0,1],[2,1,true],[3,4],[5,4,true]]'),
      symmetry('noMirror'),
      { do: 'startOffset', value: 0.2 },
      { do: 'endOffset', value: -0.1 },
      symmetry('mirrorNoCrop'),
      symmetry('mirrorCrop'),
    ],
  },
  {
    about: 'start and end offsets',
    tiles: [{ sides: 6 }],
    steps: [
      ...START,
      ...quietly(...drag(0, 0, [10, 12])),
      ...[-0.5, -0.3, 0.25, 0.5].map((value): Action => ({ do: 'startOffset', value })),
      symmetry('noMirror'),
      { do: 'startOffset', value: 0.25 },
      { do: 'endOffset', value: -0.5 },
      { do: 'endOffset', value: -0.25 },
      symmetry('mirrorCrop'),
      { do: 'endOffset', value: 0.1 },
      { do: 'endOffset', value: 0.5 },
      symmetry('mirrorNoCrop'),
    ],
  },
  {
    // The generator treats the last ray and its mirror image as one line when a determinant is below 1 px².
    about: 'mirrored rays that line up, almost line up, or never meet',
    tiles: [{ sides: 12 }],
    steps: [
      ...START,
      ...quietly(edgeList('[[0,6]]')),
      ...drag(0, 0, [20, 0], [0.005, 0], [0.001, 0], [1, 0]),
      ...quietly(...drag(0, 0, [8.994, 0])),
      { do: 'startOffset', value: 0.2 },
      { do: 'endOffset', value: 0.2 },
      symmetry('mirrorNoCrop'),
    ],
  },
  {
    about: 'edge numbers outside the tile',
    tiles: [{ sides: 12 }],
    steps: [
      ...START,
      ...TWO_POINTS,
      edgeRule('3', '-1', '2'),
      edgeRule('3', '14', '2'),
      edgeRule('3', '0', '-2'),
      edgeRule('3', '0', '15'),
      edgeRule('5', '1', '2'),
      edgeRule('20', '3', '1'),
      edgeRule('20', '14', '1'),
      edgeRule('3', '0', '12'),
      edgeList('[[13,2],[3,17]]'),
      edgeList('[[2,2]]'),
      edgeList('[[3,1],[-1,2]]'),
      edgeList('[[3,1],[2,-1]]'),
      edgeRule('3', '0', '2'),
    ],
  },
  {
    about: 'edge input that is refused',
    tiles: [{ sides: 6 }],
    steps: [
      ...START,
      edgeRule('0', '2', '2'),
      edgeRule('-2', '2', '2'),
      edgeRule('1', '2', '0'),
      edgeRule('x', '2', '2'),
      edgeRule('1', '', '2'),
      edgeRule('2.9', '1.9', '2.9'),
      edgeList(''),
      edgeList('5'),
      edgeList('[]'),
      edgeList('[[0,1],[2]]'),
      edgeList('[[0,1],[2,3,true,4]]'),
      edgeList('[[0,1],[2,2.5]]'),
      edgeList('[[0,1],[2,"3"]]'),
      edgeList('[[0,1,1],[2,3,0],[4,3,"no"]]'),
    ],
  },
  {
    about: 'several templates on one tile',
    tiles: [{ sides: 8 }],
    steps: [
      ...START,
      edgeRule('1', '0', '2'),
      { do: 'addTemplate' },
      { do: 'selectTemplate', template: 1 },
      edgeRule('2', '1', '3'),
      ...drag(1, 0, [5, 10]),
      { do: 'controlPoints', value: 2 },
      symmetry('noMirror'),
      { do: 'addTemplate' },
      { do: 'selectTemplate', template: 2 },
      edgeList('[[0,4],[2,6,true]]'),
      { do: 'controlPoints', value: 0 },
      { do: 'selectTemplate', template: 0 },
      { do: 'startOffset', value: 0.2 },
      { do: 'confirm' },
    ],
  },
  {
    about: 'unequal sides: the mirrored half is scaled by the start edge, whatever the end edge is',
    tiles: [TRAPEZOID],
    steps: [
      ...START,
      ...quietly(...drag(0, 0, [10, 10])),
      edgeRule('4', '0', '1'),
      symmetry('mirrorNoCrop'),
      symmetry('noMirror'),
      edgeRule('4', '1', '1'),
      symmetry('mirrorCrop'),
      symmetry('mirrorNoCrop'),
      edgeRule('4', '2', '1'),
      edgeRule('4', '3', '1'),
      symmetry('mirrorCrop'),
      edgeRule('1', '0', '1'),
      edgeList('[[0,1],[1,0,true],[2,3],[3,2,true]]'),
      symmetry('mirrorNoCrop'),
      edgeList('[[1,0],[0,1,true]]'),
      symmetry('noMirror'),
    ],
  },
  {
    // Selecting a template changes the field, but the drawing only follows at the next change.
    about: 'unequal sides, two templates: both are scaled by the start edge in the form, not by their own',
    tiles: [TRAPEZOID],
    steps: [
      ...quietly({ do: 'place', tile: 0 }, { do: 'place', tile: 0 }),
      ...START,
      ...quietly(...drag(0, 0, [15, -20])),
      edgeRule('4', '0', '2'),
      { do: 'addTemplate' },
      { do: 'selectTemplate', template: 1 },
      edgeRule('4', '1', '2'),
      { do: 'selectTemplate', template: 0 },
      symmetry('mirrorNoCrop'),
      { do: 'selectTemplate', template: 1 },
      symmetry('mirrorCrop'),
      { do: 'confirm' },
      { do: 'open', tile: 0 },
      { do: 'endOffset', value: 0.1 },
      { do: 'confirm' },
    ],
  },
];

const scenario: Scenario = async (session) => {
  const sessions = [];
  for (const { about, tiles, steps } of SESSIONS) {
    const app = await openEditorPage(session, { tiles });
    sessions.push({
      about,
      start: { tiles },
      ...(await recordPalette(app)),
      steps: await recordSteps(app, steps),
    });
    await app.close();
  }
  return sessions;
};

export default scenario;
