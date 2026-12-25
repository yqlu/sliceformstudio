import { corpusText, type DesignName, forEachParallel, type LegacyApp } from '../harness.ts';
import type { Scenario } from '../scenario.ts';
import {
  addConstraints,
  type ConstraintInput,
  type ConstraintType,
  type Driver,
  openOptimizer,
  type SegmentInput,
  segment,
} from './optimize-constraints.ts';

// Whole runs are in optimize-video and optimize-constraints. This records the functions they call.

interface ProbeSet {
  readonly name: string;
  readonly design: DesignName;
  readonly constraints: readonly ConstraintInput[];
  /** Added to the start vector, one probe each. The start vector itself is always probed first. */
  readonly offsets: readonly (readonly number[])[];
}

const PROBE_SETS: readonly ProbeSet[] = [
  {
    name: 'star angle: depth 2 needs at least 60 degrees',
    design: 'starter/hexagons',
    constraints: [
      { type: 'parallel', segments: [segment(0, 0, 0, 2), segment(0, 0, 2, 4)], vary: [[0], [0]] },
    ],
    offsets: [[0.1], [-0.1], [-5], [-10], [-14.9], [-15.1], [-30], [5], [10], [14.9], [40]],
  },
  {
    name: 'two Hankin angles: some angles leave the motif without strands',
    design: 'starter/kitesdarts',
    constraints: [
      {
        type: 'specificAngle',
        segments: [segment(1, 1, 0, 1), segment(0, 3, 1, 2)],
        vary: [[0], [0]],
        param: 60,
      },
    ],
    offsets: [
      [5, 0],
      [0, 5],
      [-5, 3],
      [10, 0],
      [17, 0],
      [0, 10],
      [0, 15],
      [-22, 0],
      [-22.5, -22.5],
      [-30, 0],
    ],
  },
  {
    name: 'rosette angle',
    design: 'gallery/azura',
    constraints: [{ type: 'specificLength', segments: [segment(0, 0, 1, 3)], vary: [[0]], param: 30 }],
    offsets: [[1], [-1], [10], [-10], [-19], [-21], [20], [25], [29], [31], [60]],
  },
  {
    name: 'rosette and Hankin angles together: if only the rosette is refused, the Hankin tile still changes',
    design: 'gallery/medallion',
    constraints: [
      { type: 'equalLength', segments: [segment(16, 0, 0, 1), segment(0, 0, 0, 1)], vary: [[0], [0]] },
    ],
    offsets: [
      [1, 0],
      [0, 1],
      [-5, 0],
      [0, -5],
      [20, 10],
      [22, 0],
      [23, 0],
      [30, 30],
      [0, 23],
      [0, 40],
      [-22, 0],
    ],
  },
  {
    name: 'mirrorNoCrop next to a template whose control point is far outside the tile',
    design: 'extra/optimize_example',
    constraints: [
      { type: 'collinear', segments: [segment(1, 0, 0, 1), segment(2, 5, 13, 14)], vary: [[0], []] },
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
    offsets: [
      [1, 0, 0, 0],
      [0, 1, 0, 0],
      [0, 0, 1, 0],
      [0, 0, 0, 1],
      [0, -5, 0, 0],
      [-10, 0, 0, 0],
      [0, 10, 0, 0],
      [0, 0, 0, 10],
      [0, 0, 0, -10],
      [0, 0, 10, 0],
      [0, 0, -20, 0],
    ],
  },
  {
    name: 'mirrorCrop: a point near its tile edge and past it, with constants at their default weights',
    design: 'extra/optimize_example',
    constraints: [
      { type: 'constantGradient', segments: [segment(0, 0, 1, 3)] },
      { type: 'constantLength', segments: [segment(0, 0, 1, 3)] },
      { type: 'constantAngle', segments: [segment(0, 0, 1, 3), segment(0, 0, 4, 7)] },
      { type: 'parallel', segments: [segment(0, 0, 13, 14), segment(1, 1, 3, 6)], vary: [[0], []] },
    ],
    offsets: [
      [2.4171, 0],
      [0, 3],
      [0, 7],
      [0, 8.5],
      [0, 9.5],
      [0, 20],
      [0, -10],
      [10, 0],
      [17.9, 0],
      [25, 0],
      [-10, 0],
      [0, -20],
    ],
  },
  {
    name: 'bisect, with weights',
    design: 'extra/optimize_example',
    constraints: [
      {
        type: 'bisect',
        segments: [segment(0, 0, 1, 3), segment(0, 9, 11, 13)],
        vary: [[1], [0]],
        weight: 2.5,
      },
      { type: 'constantAngle', segments: [segment(0, 0, 3, 4), segment(0, 0, 4, 7)], weight: 0.1 },
    ],
    offsets: [
      [1, 0],
      [0, 1],
      [-5, 0],
      [0, 5],
      [0, -5],
      [5, 0],
      [0, 10],
      [0, 20],
      [-30, 0],
    ],
  },
  {
    name: 'mirrorNoCrop and mirrorCrop templates on a triangle',
    design: 'gallery/brimstone',
    constraints: [
      { type: 'parallel', segments: [segment(13, 1, 0, 1), segment(13, 0, 1, 2)], vary: [[0], [0]] },
    ],
    offsets: [
      [1, 0, 0, 0],
      [0, 1, 0, 0],
      [0, 0, 1, 0],
      [0, 0, 0, 1],
      [5, 0, 0, 0],
      [0, 6, 0, 0],
      [0, 12, 0, 0],
      [-10, 0, 0, 0],
      [0, -25, 0, 0],
      [0, 0, 0, 20],
      [0, 0, 30, 0],
    ],
  },
  {
    name: 'noMirror: two points on top of each other, and strands made to cross',
    design: 'gallery/dendrite',
    constraints: [
      {
        type: 'perpendicular',
        segments: [segment(20, 0, 0, 1), segment(20, 0, 1, 2)],
        vary: [[0], [0, 1]],
      },
    ],
    offsets: [
      [1, 0, 0, 0],
      [0, 1, 0, 0],
      [0, 0, 1, 0],
      [0, 0, 0, 1],
      [10, 10, -10, -10],
      [0, -10, 0, 0],
      [-20, 0, 0, 0],
      [14, 13, 0, 0],
      [0, 0, 0, 10],
      [30, 0, 0, 0],
      [0, 25, 0, -25],
    ],
  },
  {
    name: 'noMirror with one of its two edge pairs flipped',
    design: 'gallery/lucky_7',
    constraints: [
      {
        type: 'lengthRatio',
        segments: [segment(1, 9, 1, 4), segment(1, 9, 8, 11)],
        vary: [[0, 1], [0]],
        param: 1.5,
      },
    ],
    offsets: [
      [1, 0, 0, 0, 0, 0],
      [0, 1, 0, 0, 0, 0],
      [0, 0, 1, 0, 0, 0],
      [0, 0, 0, 0, 1, 0],
      [0, 0, 0, 0, 0, 1],
      [-10, 0, 0, 0, 0, 0],
      [0, -24, 0, 0, 0, 0],
      [10, 10, 0, 0, 0, 0],
      [0, 0, 10, 0, 0, 0],
      [0, 0, 0, 0, 30, 0],
    ],
  },
  {
    name: 'two templates on one tile, collinear through both midpoints',
    design: 'gallery/foliage',
    constraints: [
      { type: 'collinear', segments: [segment(0, 6, 0, 1), segment(0, 0, 2, 4)], vary: [[0], [0, 1]] },
    ],
    offsets: [
      [1, 0, 0, 0, 0, 0],
      [0, 1, 0, 0, 0, 0],
      [0, 0, 1, 0, 0, 0],
      [0, 0, 0, 0, 0, 1],
      [0, 5, 0, 0, 0, 0],
      [0, 10, 0, 0, 0, 0],
      [0, 0, 0, 5, 0, 0],
      [0, 0, 10, 0, 0, 0],
      [0, 0, 0, -10, 0, 0],
      [0, 0, 0, 0, 12, -4.5],
      [0, 0, 0, 0, 5, 5],
    ],
  },
];

const FIRST_CORNER = segment(0, 0, 0, 1);
/** Pairs of segments in optimize_example, to evaluate every kind of constraint on. */
const PAIRS: readonly { name: string; segments: readonly [SegmentInput, SegmentInput] }[] = [
  { name: 'meet at a corner', segments: [FIRST_CORNER, segment(0, 0, 1, 3)] },
  { name: 'cross near their ends', segments: [segment(0, 0, 1, 3), segment(0, 9, 11, 13)] },
  { name: 'cross in the middle of a tile', segments: [segment(1, 0, 1, 3), segment(1, 2, 6, 8)] },
  { name: 'cross at a right angle', segments: [segment(1, 0, 3, 6), segment(1, 1, 3, 6)] },
  { name: 'do not reach each other', segments: [segment(0, 0, 3, 4), segment(0, 3, 10, 11)] },
  { name: 'share an end on a tile edge', segments: [segment(1, 0, 0, 1), segment(2, 5, 13, 14)] },
  { name: 'point the same way in different tiles', segments: [FIRST_CORNER, segment(3, 1, 0, 1)] },
  { name: 'are the same segment', segments: [FIRST_CORNER, FIRST_CORNER] },
];

interface Tile {
  polygonID: number;
  patterns: { intersectedVertices: { intersect: boolean }[] }[];
}
type Function1 = (x: number) => number;
type FunctionN = (x: number[]) => number;
type Interval = [number, number];
type Powell = (start: number[], f: FunctionN, eps: number, callback: (result: number[]) => void) => unknown;
interface LegacyConstraint {
  evaluate(): number;
  withInput?: { paramValue: number };
}
interface LegacySegment {
  patternHandles: { fix: boolean }[];
}
interface ConstraintSpec {
  numSegments: number;
  constructor: (segments: LegacySegment[]) => LegacyConstraint;
}

declare const _: { cloneDeep<T>(value: T): T };
declare const recorder: { list<T, U>(items: ArrayLike<T>, f: (item: T, index: number) => U): U[] };
declare const optimizer: Driver;
declare const assembleSVGDrawer: { palettePolygons: Tile[] };
declare const optimizationConstraints: LegacyConstraint[];
declare function createObjectives(constraints: LegacyConstraint[]): { optimize(): unknown };
declare function getRepulsionForce(tile: Tile): number;
declare function makeSegment(params: object): LegacySegment;
declare function bracket(f: Function1, start: number, eps: number): Interval;
declare function goldsec(interval: Interval, f: Function1, eps: number): number;
declare let powell: Powell;
declare let polygonAddPatternMetadata: (tile: Tile) => void;
declare const enforceParallel: ConstraintSpec;
declare const enforcePerpendicular: ConstraintSpec;
declare const enforceCollinear: ConstraintSpec;
declare const enforceEqualLength: ConstraintSpec;
declare const enforceBisection: ConstraintSpec;
declare const enforceConstantGradient: ConstraintSpec;
declare const enforceConstantLength: ConstraintSpec;
declare const enforceConstantAngle: ConstraintSpec;
declare const enforceSpecificAngle: ConstraintSpec;
declare const enforceSpecificGradient: ConstraintSpec;
declare const enforceSpecificLength: ConstraintSpec;
declare const enforceLengthRatio: ConstraintSpec;
declare const enforceLengthDifference: ConstraintSpec;

/** What installProbes adds to the page. */
interface Probes {
  probe(offsets: readonly (readonly number[])[]): unknown;
  evaluate(pairs: typeof PAIRS): unknown;
  search(): unknown;
}

/** Runs in the page, after the optimizer driver. */
function installProbes(): void {
  const { list } = recorder;
  const precise = (x: number) => (Number.isFinite(x) ? Number(x.toPrecision(12)) : String(x));
  const attempt = <T>(f: () => T) => {
    try {
      return f();
    } catch (error) {
      return String(error);
    }
  };

  /** The start vector and the function the app hands to its search, taken without letting it search. */
  const captureObjective = () => {
    const original = powell;
    let captured: { start: number[]; f: FunctionN } | undefined;
    powell = (start, f) => {
      captured = { start, f };
    };
    createObjectives(optimizationConstraints).optimize();
    powell = original;
    if (!captured) throw new Error('The optimizer did not start a search');
    return captured;
  };

  const crossingsOf = (tile: Tile) =>
    list(tile.patterns, (p) => list(p.intersectedVertices, (v) => (v.intersect ? 'x' : 'o')).join(''));

  const probe: Probes['probe'] = (offsets) => {
    const palette = _.cloneDeep(assembleSVGDrawer.palettePolygons);
    const tileDefs = () => list(optimizer.tileDefs(), (def) => JSON.stringify(def));
    const untouched = tileDefs();
    const restore = () => {
      assembleSVGDrawer.palettePolygons = _.cloneDeep(palette);
    };
    const { start, f } = captureObjective();
    const variables = optimizer.variables();
    const varied = palette.filter((t) => variables.some((v) => v.polygonID === t.polygonID));
    const values = () => list(optimizationConstraints, (c) => attempt(() => precise(c.evaluate())));
    const repulsion = () =>
      list(varied, ({ polygonID }) => {
        const tile = assembleSVGDrawer.palettePolygons.find((t) => t.polygonID === polygonID);
        return { polygonID, force: tile ? precise(getRepulsionForce(tile)) : null };
      });

    const at = (offset: readonly number[]) => {
      restore();
      const vector = list(start, (x, i) => x + (offset[i] ?? 0));
      const generated: object[] = [];
      const original = polygonAddPatternMetadata;
      polygonAddPatternMetadata = (tile) => {
        original(tile);
        generated.push({ polygonID: tile.polygonID, crosses: crossingsOf(tile) });
      };
      const total = attempt(() => precise(f(vector)));
      polygonAddPatternMetadata = original;
      const rejected = total === 1e10;
      const now = tileDefs();
      return {
        offset,
        vector: list(vector, precise),
        total,
        rejected,
        paletteChanged: palette.filter((_tile, i) => now[i] !== untouched[i]).length,
        // A refused tile keeps its old strands in the palette, so these would describe the wrong ones.
        ...(rejected ? { generated } : { values: values(), repulsion: repulsion() }),
      };
    };

    const zero = list(start, () => 0);
    const loaded = {
      values: values(),
      repulsion: repulsion(),
      strands: list(varied, (tile) => ({ polygonID: tile.polygonID, crosses: crossingsOf(tile) })),
    };
    const atStart = at(zero);
    const probes = list(offsets, at);
    if (JSON.stringify(at(zero)) !== JSON.stringify(atStart)) throw new Error('A probe changed a later one');
    restore();
    if (JSON.stringify(tileDefs()) !== JSON.stringify(untouched)) throw new Error('Palette not restored');
    return { constraints: optimizer.constraints(), variables, loaded, start: atStart, probes };
  };

  const evaluate: Probes['evaluate'] = (pairs) => {
    const specs: [ConstraintType, ConstraintSpec, number?][] = [
      ['parallel', enforceParallel],
      ['perpendicular', enforcePerpendicular],
      ['collinear', enforceCollinear],
      ['equalLength', enforceEqualLength],
      ['bisect', enforceBisection],
      ['constantAngle', enforceConstantAngle],
      ['specificAngle', enforceSpecificAngle, 60],
      ['lengthRatio', enforceLengthRatio, 1.5],
      ['lengthDiff', enforceLengthDifference, 5],
      ['constantGradient', enforceConstantGradient],
      ['constantLength', enforceConstantLength],
      ['specificGradient', enforceSpecificGradient, 30],
      ['specificLength', enforceSpecificLength, 20],
    ];
    const make = ({ group, tile, strand, vertexRange }: SegmentInput, varied: boolean) => {
      const params = { groupIdx: group, tileIdx: tile, patternIdx: strand, vertexRange, this: null };
      const made = makeSegment(params);
      list(made.patternHandles, (h) => {
        h.fix = !varied;
      });
      return made;
    };
    return list(pairs, ({ name, segments: [a, b] }) => ({
      name,
      segments: [a, b],
      values: Object.fromEntries(
        list(specs, ([type, spec, param]) => {
          const value = (variedA: boolean, variedB: boolean) =>
            attempt(() => {
              const both = [make(a, variedA), make(b, variedB)];
              const constraint = spec.constructor(both.slice(0, spec.numSegments));
              if (constraint.withInput && param !== undefined) constraint.withInput.paramValue = param;
              return precise(constraint.evaluate());
            });
          if (type !== 'collinear') return [type, value(true, true)] as const;
          return [
            type,
            {
              firstFixed: value(false, true),
              secondFixed: value(true, false),
              bothVaried: value(true, true),
            },
          ] as const;
        }),
      ),
    }));
  };

  const search = () => {
    const eps = 0.001;
    const oneVariable: { name: string; formula: string; f: Function1; starts: number[] }[] = [
      { name: 'parabola', formula: '(x - 3)^2', f: (x) => (x - 3) ** 2, starts: [0, 10, 3] },
      { name: 'absolute value', formula: '|x + 2|', f: (x) => Math.abs(x + 2), starts: [0, -2.0005] },
      {
        name: 'two valleys',
        formula: 'x^4 - 3 x^2 + x',
        f: (x) => x ** 4 - 3 * x ** 2 + x,
        starts: [0, 0.2, 2],
      },
      {
        name: 'flat bottom',
        formula: 'max(0, x^2 - 1)',
        f: (x) => Math.max(0, x ** 2 - 1),
        starts: [0, 2],
      },
      {
        name: 'wall',
        formula: '|x - 1|, or 10^10 when x > 0.5',
        f: (x) => (x > 0.5 ? 1e10 : Math.abs(x - 1)),
        starts: [0],
      },
      { name: 'levels off', formula: 'e^(-x)', f: (x) => Math.exp(-x), starts: [0] },
    ];
    const counted = (f: Function1, limit: number) => {
      const visited: number[] = [];
      const counter = (x: number) => {
        // bracket never returns on a function that keeps falling or levels off.
        if (visited.length >= limit) throw new Error(`stopped after ${limit} evaluations`);
        visited.push(x);
        return f(x);
      };
      return { counter, visited };
    };
    const lines = list(oneVariable, ({ name, formula, f, starts }) => ({
      name,
      formula,
      runs: list(starts, (start) => {
        const outer = counted(f, 10_000);
        const interval = attempt(() => bracket(outer.counter, start, eps));
        const bracketed = {
          start,
          eps,
          interval: typeof interval === 'string' ? interval : list(interval, precise),
          evaluations: outer.visited.length,
          visited: list(outer.visited.slice(0, 60), precise),
        };
        if (typeof interval === 'string') return { bracket: bracketed };
        const inner = counted(f, 10_000);
        const x = goldsec(interval, inner.counter, eps);
        return {
          bracket: bracketed,
          goldsec: {
            result: precise(x),
            evaluations: inner.visited.length,
            distinct: new Set(inner.visited).size,
          },
        };
      }),
    }));

    const manyVariables: { name: string; formula: string; f: (...x: number[]) => number; start: number[] }[] =
      [
        {
          name: 'shifted bowl',
          formula: '(x - 1)^2 + (y + 2)^2',
          f: (x = 0, y = 0) => (x - 1) ** 2 + (y + 2) ** 2,
          start: [0, 0],
        },
        {
          name: 'tilted bowl',
          formula: 'x^2 + x y + y^2 - 3 x',
          f: (x = 0, y = 0) => x ** 2 + x * y + y ** 2 - 3 * x,
          start: [5, 5],
        },
        {
          name: 'Rosenbrock',
          formula: '(1 - x)^2 + 100 (y - x^2)^2',
          f: (x = 0, y = 0) => (1 - x) ** 2 + 100 * (y - x ** 2) ** 2,
          start: [-1.2, 1],
        },
        {
          name: 'creased, three variables',
          formula: '|x - 1| + 2 |y - x| + (z + y)^2',
          f: (x = 0, y = 0, z = 0) => Math.abs(x - 1) + 2 * Math.abs(y - x) + (z + y) ** 2,
          start: [0, 0, 0],
        },
        {
          name: 'already at the minimum',
          formula: 'x^2 + y^2',
          f: (x = 0, y = 0) => x * x + y * y,
          start: [0, 0],
        },
      ];
    const runs = list(manyVariables, ({ name, formula, f, start }) => {
      const visited: number[][] = [];
      const counter = (x: number[]) => {
        visited.push(list(x, (xi) => xi));
        return f(...x);
      };
      return new Promise((resolve) => {
        powell(
          list(start, (x) => x),
          counter,
          eps,
          (result) =>
            resolve({
              name,
              formula,
              start,
              eps,
              result: list(result, precise),
              value: precise(f(...result)),
              evaluations: visited.length,
              lastVisited: list(visited[visited.length - 1] ?? [], precise),
              visited: list(visited.slice(0, 80), (x) => list(x, precise)),
            }),
        );
      });
    });
    return Promise.all(runs).then((done) => JSON.stringify({ oneVariable: lines, powell: done }));
  };

  Object.assign(window, { probes: { probe, evaluate, search } });
}

const scenario: Scenario = async (session) => {
  const sets: object[] = [];
  const sections: { evaluate?: unknown; search?: unknown } = {};
  const withApp = async (design: DesignName, job: (app: LegacyApp) => Promise<void>) => {
    const app = await openOptimizer(session, corpusText(design));
    try {
      await app.page.evaluate(installProbes);
      await job(app);
    } finally {
      await app.close();
    }
  };
  const jobs: (() => Promise<void>)[] = [
    ...PROBE_SETS.map(({ name, design, constraints, offsets }, i) => () => {
      return withApp(design, async (app) => {
        await addConstraints(app, constraints);
        const probed = await app.read<object>(`probes.probe(${JSON.stringify(offsets)})`);
        sets[i] = { name, design, ...probed };
      });
    }),
    () =>
      withApp('extra/optimize_example', async (app) => {
        sections.evaluate = await app.read(`probes.evaluate(${JSON.stringify(PAIRS)})`);
        sections.search = JSON.parse(await app.page.evaluate<string>('probes.search()'));
      }),
  ];
  await forEachParallel(jobs, 4, (job) => job());
  return {
    totals: sets,
    evaluate: { design: 'extra/optimize_example', pairs: sections.evaluate },
    search: sections.search,
  };
};
export default scenario;
