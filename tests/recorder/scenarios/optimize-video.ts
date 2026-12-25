import { corpusText, type DesignName } from '../harness.ts';
import type { Scenario } from '../scenario.ts';
import { type ConstraintInput, openOptimizer, recordRun, segment } from './optimize-constraints.ts';

// The five runs in the video for "Beautification of Islamic Patterns via Constraint Satisfaction"
// (https://youtu.be/60PqB_Gh-nE). The video shows the values below but not which segments were picked,
// so these are segments whose value before the run is the same to three digits.

interface VideoRun {
  readonly time: string;
  /** As read off the screen, one pair for each constraint. */
  readonly shown: readonly { readonly before: string; readonly after: string }[];
  /** Left out when every value before the run matches. */
  readonly difference?: string;
  readonly constraints: readonly ConstraintInput[];
}

const DESIGN: DesignName = 'extra/optimize_example';

const RUNS: readonly VideoRun[] = [
  {
    time: '0:07-0:40',
    shown: [
      { before: '8.53°', after: '0.000165°' },
      { before: '6.95°', after: '0.000794°' },
    ],
    difference:
      'No pair in this file is 6.95° away from 60°. A few start at 8.53° with the older Collinear formula, but ' +
      'they are far apart. This similar pair also ends at zero, and the later runs match after it.',
    constraints: [
      {
        type: 'collinear',
        segments: [segment(1, 0, 0, 1), segment(2, 5, 13, 14)],
        vary: [[0], []],
      },
      {
        type: 'specificAngle',
        segments: [segment(1, 0, 1, 3), segment(1, 2, 6, 8)],
        vary: [
          [0, 1],
          [0, 1],
        ],
        param: 60,
      },
    ],
  },
  {
    time: '0:44-0:57',
    shown: [{ before: '3.45°', after: '0.0000336°' }],
    constraints: [
      { type: 'parallel', segments: [segment(1, 0, 3, 6), segment(2, 5, 13, 14)], vary: [[], [0]] },
    ],
  },
  {
    time: '1:00-1:08',
    shown: [{ before: '18°', after: '0.000188°' }],
    constraints: [
      { type: 'parallel', segments: [segment(1, 0, 1, 3), segment(1, 4, 1, 2)], vary: [[1], []] },
    ],
  },
  {
    time: '1:16-1:38',
    shown: [
      { before: '10.7px', after: '1.34px' },
      { before: '38.6°', after: '0.000316°' },
    ],
    constraints: [
      { type: 'bisect', segments: [segment(0, 0, 1, 3), segment(0, 9, 11, 13)], vary: [[1], [0]] },
      { type: 'parallel', segments: [segment(0, 0, 3, 4), segment(0, 3, 10, 11)], vary: [[0], [1]] },
    ],
  },
  {
    time: '1:46-2:02',
    shown: [{ before: '13.8°', after: '0.0000741°' }],
    constraints: [
      {
        type: 'parallel',
        segments: [segment(0, 0, 4, 7), segment(0, 3, 7, 10)],
        vary: [
          [0, 1],
          [0, 1],
        ],
      },
    ],
  },
];

const scenario: Scenario = async (session) => {
  const app = await openOptimizer(session, corpusText(DESIGN));
  const runs: object[] = [];
  try {
    for (const { constraints, ...video } of RUNS) {
      runs.push({ video, ...(await recordRun(app, constraints)) });
    }
  } finally {
    await app.close();
  }
  return { design: DESIGN, runs };
};
export default scenario;
