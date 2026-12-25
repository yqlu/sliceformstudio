import { corpusText, type DesignName, forEachParallel, type LegacyApp, type Session } from '../harness.ts';
import type { Scenario } from '../scenario.ts';
import { openEditorPage, perform } from './pattern-editor.ts';

/** The legacy toolbar button is `#${type}Constraint`. */
export type ConstraintType =
  | 'parallel'
  | 'perpendicular'
  | 'collinear'
  | 'equalLength'
  | 'bisect'
  | 'constantGradient'
  | 'constantLength'
  | 'constantAngle'
  | 'specificAngle'
  | 'specificGradient'
  | 'specificLength'
  | 'lengthRatio'
  | 'lengthDiff';

/** `vertexRange` indexes intersectedVertices, which recordings call `stops`. */
export interface SegmentInput {
  readonly group: number;
  readonly tile: number;
  readonly strand: number;
  readonly vertexRange: readonly [number, number];
}

export interface Handle {
  readonly polygonID: number;
  readonly isCustom: boolean;
  readonly customIdx: number | null;
  readonly customTemplateIdx: number | null;
  /** Where the handle is in intersectedVertices. */
  readonly intersectingIdx: number;
}

export interface ConstraintInput {
  readonly type: ConstraintType;
  readonly segments: readonly SegmentInput[];
  /** For each segment, positions in its patternHandles to vary. Left out for the constant* kinds, which offer none. */
  readonly vary?: readonly (readonly number[])[];
  readonly param?: number;
  /** Left out: the weight the legacy app starts with. */
  readonly weight?: number;
}

/** What the page's driver offers, as window.optimizer. Everything it returns is plain JSON. */
export interface Driver {
  handles(address: StrandAddress): unknown;
  /** Where the canvas shows a segment. Constraints read the palette's strand instead. */
  drawnEnds(segment: SegmentInput): [number, number][];
  add(constraint: ConstraintInput): string[];
  constraints(): unknown[];
  /** The free points, in the order their coordinates have in the search vector. */
  variables(): Handle[];
  values(): unknown;
  optimize(): Promise<string>;
  tileDefs(polygonIDs?: number[]): unknown[];
  reorderedTiles(): unknown[];
  reset(): void;
}

export interface StrandAddress {
  readonly polygonID: number;
  readonly strand: number;
}

interface LegacyHandle {
  polygonID: number;
  isCustom: boolean;
  customIdx?: number;
  customTemplateIdx?: number;
  intersectingIdx: number;
  fix: boolean;
}
interface LegacySegment {
  originalParams: { groupIdx: number; tileIdx: number; patternIdx: number; vertexRange: [number, number] };
  patternHandles: LegacyHandle[];
  getCoords(): [number, number][];
}
interface LegacyConstraint {
  evaluate(): number;
  factor: number;
  segments: LegacySegment[];
  displayName: string;
  withInput?: { paramValue: number };
}
interface LegacyVertex {
  coords: [number, number];
  intersect: boolean;
}
interface LegacyStrand {
  start: { edge: { index: number } };
  end: { edge: { index: number } };
  intersectedVertices: LegacyVertex[];
  customIndex?: number;
}
interface LegacyTile {
  polygonID: number;
  patterns: LegacyStrand[];
}
/** The data behind a path the user can click to pick a segment. */
interface PickedSegment {
  groupIdx: number;
  tileIdx: number;
  patternIdx: number;
  startIdx: number;
  endIdx: number;
  vertices: LegacyVertex[];
  curRange: { idx: number }[];
}
type WithData<T> = SVGGraphicsElement & { __data__: T };

declare const polylist: { tiles: LegacyTile[] }[];
declare const assembleSVGDrawer: { palettePolygons: LegacyTile[] };
declare const optimizationConstraints: LegacyConstraint[];
declare function makeSegment(params: object): LegacySegment;
declare function createObjectives(constraints: LegacyConstraint[]): {
  evaluate(): number;
  getInterface(): LegacyHandle[];
  optimize(): Promise<number[]>;
};
declare function optimizeDesignClick(): void;
declare function deleteAllConstraints(): void;
declare let updateCustomTemplates: (
  vector: number[],
  handles: LegacyHandle[],
  evaluate: () => number,
) => number;
declare let powell: (start: number[], ...rest: unknown[]) => unknown;
declare const _: {
  find<T>(items: T[], test: (item: T) => boolean): T | undefined;
  findIndex<T>(items: T[], test: (item: T) => boolean): number;
  flatten<T>(items: T[][]): T[];
  pluck<T, K extends keyof T>(items: T[], key: K): T[K][];
};
declare const recorder: {
  list<T, U>(items: ArrayLike<T>, f: (item: T, index: number) => U): U[];
  round(x: number, digits?: number): number;
  tileDef(tile: LegacyTile): { polygonID: number; motif: unknown; stored: unknown };
};

/** Runs in the page. Clicks through the optimize view and reports its state. */
function installDriver(): void {
  const { list, round, tileDef } = recorder;
  /** Objective values span ten orders of magnitude, so keep significant digits instead of decimals. */
  const precise = (x: number) => (Number.isFinite(x) ? Number(x.toPrecision(12)) : String(x));

  const errors: string[] = [];
  window.addEventListener('error', (e) => errors.push(String(e.error)));

  const click = (node: Element | null | undefined, what: string) => {
    if (!node) throw new Error(`Nothing to click: ${what}`);
    if (node.classList.contains('disabled')) throw new Error(`Disabled: ${what}`);
    node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  };
  const nodes = <T>(selector: string) =>
    list(document.querySelectorAll(selector), (node) => node as WithData<T>);

  const handle = (h: LegacyHandle): Handle => ({
    polygonID: h.polygonID,
    isCustom: h.isCustom,
    customIdx: h.customIdx ?? null,
    customTemplateIdx: h.customTemplateIdx ?? null,
    intersectingIdx: h.intersectingIdx,
  });

  const describe = (segment: LegacySegment) => {
    const p = segment.originalParams;
    return {
      group: p.groupIdx,
      tile: p.tileIdx,
      strand: p.patternIdx,
      vertexRange: [p.vertexRange[0], p.vertexRange[1]],
      polygonID: polylist[p.groupIdx]?.tiles[p.tileIdx]?.polygonID,
      ends: list(segment.getCoords(), (c) => [round(c[0]), round(c[1])]),
      patternHandles: list(segment.patternHandles, (h) => ({ ...handle(h), varied: !h.fix })),
    };
  };

  /** The handles of every segment that can be picked on one strand, on the first copy of its tile. */
  const handles = ({ polygonID, strand }: StrandAddress) => {
    for (let g = 0; g < polylist.length; g++) {
      const tiles = polylist[g]?.tiles ?? [];
      const t = _.findIndex(tiles, (tile) => tile.polygonID === polygonID);
      const pattern = tiles[t]?.patterns[strand];
      if (!pattern) continue;
      const stops = pattern.intersectedVertices;
      const segments: unknown[] = [];
      for (let from = 0; from < stops.length - 1; from++) {
        for (let to = from + 1; to < stops.length; to++) {
          const params = { groupIdx: g, tileIdx: t, patternIdx: strand, vertexRange: [from, to], this: null };
          try {
            const offered = list(makeSegment(params).patternHandles, (h) =>
              h.isCustom ? [h.customTemplateIdx, h.intersectingIdx] : [null, h.intersectingIdx],
            );
            segments.push({ vertexRange: [from, to], handles: offered });
          } catch (error) {
            segments.push({ vertexRange: [from, to], error: String(error) });
          }
          if (!stops[to]?.intersect) break; // a segment can't turn a corner
        }
      }
      return {
        group: g,
        tile: t,
        polygonID,
        strand,
        template: pattern.customIndex ?? null,
        /** For each entry of intersectedVertices, 1 for a crossing and 0 for a corner or a free end. */
        crosses: list(stops, (v) => (v.intersect ? 1 : 0)),
        segments,
      };
    }
    throw new Error(`No tile ${polygonID} with strand ${strand}`);
  };

  const drawnEnds = (s: SegmentInput) => {
    const [from, to] = s.vertexRange;
    const picked = nodes<PickedSegment>('.pattern-segment').find(
      ({ __data__: d }) => d.groupIdx === s.group && d.tileIdx === s.tile && d.patternIdx === s.strand,
    )?.__data__;
    return list([from, to], (i): [number, number] => {
      const [x = Number.NaN, y = Number.NaN] = picked?.vertices[i]?.coords ?? [];
      return [round(x), round(y)];
    });
  };

  /** Moves one end of a picked segment to another crossing, the way dragging it does. */
  const drag = (picked: PickedSegment, isStart: boolean, to: number) => {
    const end = picked.curRange[isStart ? 0 : 1];
    if (!end || end.idx === to) return;
    type EndData = { seg: PickedSegment; isStart: boolean };
    const node = nodes<EndData>('.pattern-segment-endpoint').find(
      (n) => n.__data__.seg === picked && n.__data__.isStart === isStart,
    );
    const matrix = (node?.parentNode as SVGGraphicsElement | null | undefined)?.getScreenCTM();
    const target = picked.vertices[to];
    if (!node || !matrix || !target) throw new Error('Nothing to drag');
    const at = new DOMPoint(target.coords[0], target.coords[1]).matrixTransform(matrix);
    const mouse = { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, view: window };
    node.dispatchEvent(new MouseEvent('mousedown', mouse));
    window.dispatchEvent(new MouseEvent('mousemove', mouse));
    window.dispatchEvent(new MouseEvent('mouseup', mouse));
    if (end.idx !== to) throw new Error(`Dragged to ${end.idx} instead of ${to}`);
  };

  const setField = (selector: string, value: number) => {
    const fields = document.querySelectorAll<HTMLInputElement>(selector);
    const field = fields[fields.length - 1];
    if (!field) throw new Error(`No field ${selector}`);
    field.value = String(value);
    field.dispatchEvent(new FocusEvent('blur'));
  };

  /** Returns the errors the app threw. It stops at the first, as a user would be stuck there. */
  const add = (constraint: ConstraintInput) => {
    errors.length = 0;
    click(document.querySelector(`#${constraint.type}Constraint`), constraint.type);
    list(constraint.segments, (s) => {
      const node = nodes<PickedSegment>('.pattern-segment').find(
        ({ __data__: d }) =>
          d.groupIdx === s.group &&
          d.tileIdx === s.tile &&
          d.patternIdx === s.strand &&
          d.startIdx <= s.vertexRange[0] &&
          d.endIdx >= s.vertexRange[1],
      );
      click(node, 'segment');
      if (!node) return;
      drag(node.__data__, true, s.vertexRange[0] - node.__data__.startIdx);
      drag(node.__data__, false, s.vertexRange[1] - node.__data__.startIdx);
    });
    click(document.querySelector('#nextOptimizeBtn'), 'Next');
    if (errors.length > 0) return list(errors, (e) => e);
    const vary = constraint.vary;
    if (vary) {
      const circles = () =>
        nodes<LegacyHandle & { seg: LegacySegment }>('.pattern-segment-fixable-point.clickable');
      const picked: LegacySegment[] = [];
      list(circles(), (n) => {
        if (!picked.includes(n.__data__.seg)) picked.push(n.__data__.seg);
      });
      list(picked, (segment, s) =>
        list(segment.patternHandles, (h, i) => {
          const wanted = vary[s]?.includes(i) ?? false;
          if (wanted === h.fix)
            click(
              circles().find((n) => n.__data__ === h),
              'handle',
            );
        }),
      );
      // Handles for the same control point are switched together, so check the result.
      list(picked, (segment, s) =>
        list(segment.patternHandles, (h, i) => {
          if ((vary[s]?.includes(i) ?? false) === h.fix) throw new Error(`Handle ${s}.${i} can't differ`);
        }),
      );
      click(document.querySelector('#nextOptimizeBtn'), 'Finish');
      if (errors.length > 0) return list(errors, (e) => e);
    }
    if (constraint.param !== undefined)
      setField('.constraint-row:last-child .constraintParam', constraint.param);
    if (constraint.weight !== undefined)
      setField('.constraint-row:last-child .constraintScale', constraint.weight);
    return list(errors, (e) => e);
  };

  const constraints = () =>
    list(optimizationConstraints, (c) => ({
      displayName: c.displayName.trim(),
      weight: c.factor,
      param: c.withInput?.paramValue ?? null,
      segments: list(c.segments, describe),
    }));

  const values = () => ({
    each: list(optimizationConstraints, (c) => precise(c.evaluate())),
    weightedSum: precise(createObjectives(optimizationConstraints).evaluate()),
    shown: list(document.querySelectorAll('.objectiveLabel'), (n) => n.textContent),
    shownParams: list(document.querySelectorAll<HTMLInputElement>('.constraintParam'), (n) => n.value),
    shownSum: document.querySelector('.strip-table small')?.textContent,
  });

  const tileDefs = (polygonIDs?: number[]) =>
    list(
      assembleSVGDrawer.palettePolygons.filter((t) => !polygonIDs || polygonIDs.includes(t.polygonID)),
      (t) => {
        const { polygonID, motif, stored } = tileDef(t);
        return { polygonID, motif, strands: stored };
      },
    );

  const variables = () => list(createObjectives(optimizationConstraints).getInterface(), handle);

  /**
   * Presses Optimize. `result` is what the search returns, but the app draws whatever the palette holds
   * after the last try. That is `applied`, the last vector that changed no crossing, unless a later try
   * was refused or threw after some of its tiles had been replaced. `rejected` counts refused tries.
   */
  const optimize = async () => {
    const original = updateCustomTemplates;
    const originalPowell = powell;
    let start: (number | string)[] | undefined;
    let evaluations = 0;
    let rejected = 0;
    let firstTry: { vector: (number | string)[]; total: number | string } | undefined;
    let accepted: (number | string)[] = [];
    powell = (from, ...rest) => {
      start = list(from, precise);
      return originalPowell(from, ...rest);
    };
    updateCustomTemplates = (vector, handles, evaluate) => {
      evaluations++;
      firstTry ??= { vector: list(vector, precise), total: 'threw' };
      const total = original(vector, handles, evaluate);
      if (evaluations === 1) firstTry.total = precise(total);
      if (total === 1e10) rejected++;
      else accepted = list(vector, precise);
      return total;
    };
    // The app never notices an error during a run: its promise just stays pending.
    const listening = new AbortController();
    const failure = new Promise<string>((resolve) => {
      const { signal } = listening;
      window.addEventListener('unhandledrejection', (e) => resolve(String(e.reason)), { signal });
      window.addEventListener('error', (e) => resolve(String(e.error)), { signal });
    });
    const outcome = await Promise.race([createObjectives(optimizationConstraints).optimize(), failure]);
    listening.abort();
    updateCustomTemplates = original;
    powell = originalPowell;
    const failed = typeof outcome === 'string';
    return JSON.stringify({
      variables: variables(),
      start,
      firstTry,
      result: failed ? null : list(outcome, precise),
      error: failed ? outcome : undefined,
      applied: accepted,
      evaluations,
      rejected,
    });
  };

  /**
   * A run regenerates the canvas tiles but only updates palette tiles it varied, so the two can list
   * the same strands in a different order.
   */
  const reorderedTiles = () => {
    const edges = (tile: LegacyTile) =>
      list(tile.patterns, (p) => [p.start.edge.index, p.end.edge.index] as const);
    const out: unknown[] = [];
    list(assembleSVGDrawer.palettePolygons, (def) => {
      const placed = _.find(_.flatten(_.pluck(polylist, 'tiles')), (t) => t.polygonID === def.polygonID);
      if (!placed) return;
      const [palette, canvas] = [edges(def), edges(placed)];
      if (JSON.stringify(palette) !== JSON.stringify(canvas))
        out.push({ polygonID: def.polygonID, palette, canvas });
    });
    return out;
  };

  optimizeDesignClick();
  const driver: Driver = {
    handles,
    drawnEnds,
    add,
    constraints,
    variables,
    values,
    optimize,
    tileDefs,
    reorderedTiles,
    reset: () => deleteAllConstraints(),
  };
  Object.assign(window, { optimizer: driver });
}

/**
 * Loads a file and opens the optimize view. Strip view is never opened, because it changes the strands.
 * `prepare` runs in the page before the view opens.
 */
export async function openOptimizer(session: Session, text: string, prepare = ''): Promise<LegacyApp> {
  const app = await session.open();
  await app.load(text);
  await app.run(prepare);
  await app.page.evaluate(installDriver);
  return app;
}

export async function addConstraints(app: LegacyApp, constraints: readonly ConstraintInput[]): Promise<void> {
  for (const constraint of constraints) {
    const errors = await app.read<string[]>(`optimizer.add(${JSON.stringify(constraint)})`);
    if (errors.length > 0) throw new Error(`Adding ${constraint.type}: ${errors.join()}`);
  }
}

interface Outcome {
  readonly variables: readonly Handle[];
  readonly error?: string;
}

async function pressOptimize(app: LegacyApp): Promise<Outcome> {
  let timer: NodeJS.Timeout | undefined;
  const tooLong = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('The optimizer ran for more than 40 s')), 40_000);
  });
  try {
    return JSON.parse(await Promise.race([app.page.evaluate<string>('optimizer.optimize()'), tooLong]));
  } finally {
    clearTimeout(timer);
  }
}

/** Adds the constraints, optimizes, records both sides of it and presses Reset all. */
export async function recordRun(app: LegacyApp, constraints: readonly ConstraintInput[]): Promise<object> {
  await addConstraints(app, constraints);
  const described = await app.read<object[]>('optimizer.constraints()');
  const before = await app.read<object>('optimizer.values()');
  const outcome = await pressOptimize(app);
  const varied = [...new Set(outcome.variables.map((v) => v.polygonID))];
  const record = {
    constraints: described.map((c, i) => ({ type: constraints[i]?.type, ...c })),
    before,
    outcome,
    after: outcome.error === undefined ? await app.read<object>('optimizer.values()') : null,
    tileDefs: await app.read<object>(`optimizer.tileDefs(${JSON.stringify(varied)})`),
    reorderedTiles: await app.read<object>('optimizer.reorderedTiles()'),
  };
  await app.run('optimizer.reset();');
  return record;
}

export const segment = (tile: number, strand: number, from: number, to: number): SegmentInput => ({
  group: 0,
  tile,
  strand,
  vertexRange: [from, to],
});

interface SlfmTile {
  polygonID: number;
  infer: boolean;
  patterns: unknown[];
  edges: { patterns: unknown[] }[];
  patternParams: { index: string; param1: number; param2: number };
}
interface Slfm {
  palette: SlfmTile[];
  polylist: { tiles: object[]; transform: number[][]; joinedEdges: unknown[] }[];
}

/** No bundled design has an Extended Rosette on the canvas, but Nebula has an unused one in its palette. */
function extendedRosette(): string {
  const file: Slfm = JSON.parse(corpusText('gallery/nebula'));
  const identity = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  return JSON.stringify({
    ...file,
    palette: file.palette.filter((t) => t.polygonID === 8),
    polylist: [{ tiles: [{ polygonID: 8, transform: identity }], transform: identity, joinedEdges: [] }],
  });
}

/** 812filler with the filler tile's Hankin motif replaced by Infer, as saving a file with one gives. */
function inferredFiller(): string {
  const file: Slfm = JSON.parse(corpusText('starter/812filler'));
  for (const tile of file.palette) {
    if (tile.polygonID !== 6) continue;
    tile.infer = true;
    tile.patterns = [];
    tile.patternParams.index = '4';
    for (const edge of tile.edges) edge.patterns = [];
  }
  return JSON.stringify(file);
}

/** A trapezoid, 100 px at the bottom and 50 px elsewhere, with a template that starts on one of the short sides. */
async function customTrapezoid(session: Session): Promise<string> {
  const app = await openEditorPage(session, { tiles: [{ lengths: '[2,1,1,1]', angles: '[60,120,120,60]' }] });
  await perform(app, { do: 'place', tile: 0 });
  await perform(app, { do: 'open', tile: 0 });
  await perform(app, { do: 'motif', name: 'Custom' });
  await perform(app, { do: 'edgeRule', interval: '4', start: '1', span: '2' });
  await perform(app, { do: 'symmetry', value: 'noMirror' });
  await perform(app, { do: 'confirm' });
  const slfm = await app.save();
  await app.close();
  return slfm;
}

interface Run {
  readonly name: string;
  readonly design: DesignName;
  readonly constraints: readonly ConstraintInput[];
  /** Strip view is opened and closed first. The ends of the first segment as drawn are then recorded too. */
  readonly afterStripView?: true;
}

const RUNS: readonly Run[] = [
  {
    name: 'parallel, varying a star angle',
    design: 'starter/hexagons',
    constraints: [
      {
        type: 'parallel',
        segments: [segment(0, 0, 0, 2), segment(0, 0, 2, 4)],
        vary: [[0], [0]],
      },
    ],
  },
  {
    name: 'parallel, varying a template with mirrorNoCrop',
    design: 'gallery/brimstone',
    constraints: [
      {
        type: 'parallel',
        segments: [segment(13, 1, 1, 2), segment(13, 1, 0, 1)],
        vary: [[0, 1], [0]],
      },
    ],
  },
  {
    name: 'perpendicular, varying two points of a template with noMirror',
    design: 'gallery/dendrite',
    constraints: [
      {
        type: 'perpendicular',
        segments: [segment(20, 0, 0, 1), segment(20, 0, 1, 2)],
        vary: [[0], [0, 1]],
      },
    ],
  },
  {
    name: 'collinear with a segment that has nothing varied, so its own line is the target',
    design: 'extra/optimize_example',
    constraints: [
      { type: 'collinear', segments: [segment(1, 0, 1, 3), segment(2, 9, 1, 3)], vary: [[], [0, 1]] },
    ],
  },
  {
    name: 'collinear with both varied, so the target runs through both midpoints',
    design: 'gallery/foliage',
    constraints: [
      { type: 'collinear', segments: [segment(0, 6, 0, 1), segment(10, 10, 1, 2)], vary: [[0], [0, 1]] },
    ],
  },
  {
    name: 'equal length, varying a rosette angle and a Hankin angle',
    design: 'gallery/medallion',
    constraints: [
      { type: 'equalLength', segments: [segment(16, 0, 0, 1), segment(0, 0, 0, 1)], vary: [[0], [0]] },
    ],
  },
  {
    name: 'bisect, varying a template with mirrorCrop',
    design: 'gallery/foliage',
    constraints: [{ type: 'bisect', segments: [segment(0, 0, 6, 8), segment(0, 2, 0, 2)], vary: [[0], [0]] }],
  },
  {
    name: 'constant gradient at its default weight, with parallel',
    design: 'extra/optimize_example',
    constraints: [
      { type: 'constantGradient', segments: [segment(0, 0, 4, 7)] },
      {
        type: 'parallel',
        segments: [segment(0, 0, 3, 4), segment(0, 3, 10, 11)],
        vary: [
          [0, 1],
          [0, 1],
        ],
      },
    ],
  },
  {
    name: 'constant length, with parallel',
    design: 'extra/optimize_example',
    constraints: [
      { type: 'constantLength', segments: [segment(0, 0, 1, 3)] },
      { type: 'parallel', segments: [segment(0, 0, 0, 1), segment(1, 3, 3, 6)], vary: [[0], []] },
    ],
  },
  {
    name: 'constant angle at its default weight, with parallel',
    design: 'extra/optimize_example',
    constraints: [
      { type: 'constantAngle', segments: [segment(0, 0, 1, 3), segment(0, 0, 4, 7)] },
      {
        type: 'parallel',
        segments: [segment(0, 0, 3, 4), segment(0, 3, 10, 11)],
        vary: [
          [0, 1],
          [0, 1],
        ],
      },
    ],
  },
  {
    name: 'meet at 60 degrees, varying two Hankin angles',
    design: 'starter/kitesdarts',
    constraints: [
      {
        type: 'specificAngle',
        segments: [segment(1, 1, 0, 1), segment(0, 3, 1, 2)],
        vary: [[0], [0]],
        param: 60,
      },
    ],
  },
  {
    name: 'gradient of 50 degrees, varying a Hankin angle',
    design: 'starter/heptagonal',
    constraints: [{ type: 'specificGradient', segments: [segment(2, 2, 0, 1)], vary: [[0]], param: 50 }],
  },
  {
    name: 'length of 30 px between two crossings, varying a rosette angle',
    design: 'gallery/azura',
    constraints: [{ type: 'specificLength', segments: [segment(0, 0, 1, 3)], vary: [[0]], param: 30 }],
  },
  {
    name: 'length ratio, on a strand with flipped edges and noMirror',
    design: 'gallery/lucky_7',
    constraints: [
      {
        type: 'lengthRatio',
        segments: [segment(1, 9, 1, 4), segment(1, 9, 8, 11)],
        vary: [[0, 1], [0]],
        param: 1.5,
      },
    ],
  },
  {
    name: 'length difference of 5 px, varying two star angles',
    design: 'starter/848',
    constraints: [
      {
        type: 'lengthDiff',
        segments: [segment(1, 0, 0, 1), segment(0, 0, 2, 4)],
        vary: [[0], [0]],
        param: 5,
      },
    ],
  },
  {
    name: 'parallel against perpendicular on the same segments, with weights 3 and 0.5',
    design: 'gallery/dendrite',
    constraints: [
      {
        type: 'parallel',
        segments: [segment(20, 0, 0, 1), segment(20, 0, 2, 3)],
        vary: [[0], [0]],
        weight: 3,
      },
      {
        type: 'perpendicular',
        segments: [segment(20, 0, 0, 1), segment(20, 0, 2, 3)],
        vary: [[0], [0]],
        weight: 0.5,
      },
    ],
  },
  {
    name: 'two lengths, of 20 px and then 30 px: all constraints of a type share one target',
    design: 'gallery/dendrite',
    constraints: [
      { type: 'specificLength', segments: [segment(20, 0, 0, 1)], vary: [[0]], param: 20 },
      { type: 'specificLength', segments: [segment(20, 0, 2, 3)], vary: [[0]], param: 30 },
    ],
  },
  {
    name: 'only a constant constraint, so nothing is varied',
    design: 'starter/hexagons',
    constraints: [{ type: 'constantLength', segments: [segment(0, 0, 0, 2)] }],
  },
  {
    name: 'perpendicular on exactly parallel segments',
    design: 'gallery/dendrite',
    constraints: [
      { type: 'perpendicular', segments: [segment(20, 0, 2, 3), segment(20, 1, 2, 3)], vary: [[0], [0]] },
    ],
  },
  {
    name: 'gradient on a strand whose index changes once the Hankin motif is regenerated',
    design: 'starter/heptagonal',
    constraints: [{ type: 'specificGradient', segments: [segment(1, 0, 1, 2)], vary: [[0]], param: 50 }],
  },
  {
    // Strip view took the corner out of the strand on the canvas, so its first segment is the whole strand.
    // In the palette the first segment still ends at the corner.
    name: 'length of 20 px on a strand that strip view has straightened: half of it is measured',
    design: 'gallery/girih_i',
    constraints: [{ type: 'specificLength', segments: [segment(1, 0, 0, 1)], vary: [[0]], param: 20 }],
    afterStripView: true,
  },
  {
    name: 'a Hankin angle that leaves the motif without strands, which stops the run',
    design: 'starter/kitesdarts',
    constraints: [
      {
        type: 'specificAngle',
        segments: [segment(1, 0, 0, 1), segment(0, 0, 0, 1)],
        vary: [[0], [0]],
        param: 60,
      },
    ],
  },
];

const HANDLES: readonly { design: DesignName; strands: readonly StrandAddress[] }[] = [
  { design: 'extra/optimize_example', strands: strands([24, 0], [10, 0], [10, 4]) },
  { design: 'gallery/brimstone', strands: strands([7, 0], [8, 0], [8, 1], [4, 0]) },
  { design: 'gallery/foliage', strands: strands([3, 0], [3, 6]) },
  { design: 'gallery/dendrite', strands: strands([8, 0], [9, 0], [10, 0]) },
  { design: 'gallery/lucky_7', strands: strands([21, 0], [21, 6], [21, 7], [21, 8], [21, 9]) },
  { design: 'gallery/azura', strands: strands([0, 0], [7, 0], [7, 6]) },
  { design: 'gallery/royalty_ii', strands: strands([7, 0]) },
  { design: 'gallery/royalty', strands: strands([42, 0], [42, 1], [42, 2]) },
  { design: 'gallery/wreath', strands: strands([22, 0], [22, 19]) },
  { design: 'gallery/strata', strands: strands([15, 0], [15, 1], [15, 2]) },
  { design: 'gallery/estuary', strands: strands([5, 0], [6, 0]) },
  { design: 'starter/18filler', strands: strands([4, 0]) },
  { design: 'starter/10filler', strands: strands([5, 0], [5, 1], [5, 2], [5, 3], [5, 4], [5, 5]) },
];

function strands(...pairs: readonly (readonly [polygonID: number, strand: number])[]): StrandAddress[] {
  return pairs.map(([polygonID, strand]) => ({ polygonID, strand }));
}

/** Constraints that throw while they are being added. */
const REFUSED: readonly Run[] = [
  {
    name: 'a straight strand between two crossings has no corner to use as a handle',
    design: 'starter/10filler',
    constraints: [{ type: 'specificLength', segments: [segment(1, 4, 0, 1)], vary: [[0]] }],
  },
  {
    name: 'bisect on segments that meet at a corner',
    design: 'extra/optimize_example',
    constraints: [
      { type: 'bisect', segments: [segment(0, 0, 0, 1), segment(0, 0, 1, 3)], vary: [[0], [0, 1]] },
    ],
  },
];

const strandCounts = (app: LegacyApp) =>
  app.read<object[]>(
    'recorder.list(polylist[0].tiles, (t) => ({ polygonID: t.polygonID, strands: t.patterns.length }))',
  );

const scenario: Scenario = async (session) => {
  const runs: object[] = [];
  const handles: object[] = [];
  const refused: object[] = [];
  const constructed: object[] = [];

  const withApp = async (text: string, job: (app: LegacyApp) => Promise<void>, prepare?: string) => {
    const app = await openOptimizer(session, text, prepare);
    try {
      await job(app);
    } finally {
      await app.close();
    }
  };
  const jobs: (() => Promise<void>)[] = [
    ...RUNS.map(({ name, design, constraints, afterStripView }, i) => () => {
      return withApp(
        corpusText(design),
        async (app) => {
          const drawn = afterStripView && {
            afterStripView,
            drawnEnds: await app.read(`optimizer.drawnEnds(${JSON.stringify(constraints[0]?.segments[0])})`),
          };
          runs[i] = { name, design, ...drawn, ...(await recordRun(app, constraints)) };
        },
        afterStripView && 'stripViewClick(); tileViewClick();',
      );
    }),
    ...HANDLES.map(({ design, strands }, i) => () => {
      return withApp(corpusText(design), async (app) => {
        handles[i] = {
          design,
          strands: await app.read(
            `recorder.list(${JSON.stringify(strands)}, (address) => optimizer.handles(address))`,
          ),
        };
      });
    }),
    ...REFUSED.map(({ name, design, constraints }, i) => () => {
      return withApp(corpusText(design), async (app) => {
        refused[i] = {
          name,
          design,
          constraints,
          errors: await app.read(`optimizer.add(${JSON.stringify(constraints[0])})`),
          constraintsInList: await app.read('optimizationConstraints.length'),
        };
      });
    }),
    () => {
      const slfm = extendedRosette();
      return withApp(slfm, async (app) => {
        constructed[0] = {
          name: 'perpendicular, varying an Extended Rosette angle',
          slfm,
          handles: await app.read('optimizer.handles({ polygonID: 8, strand: 0 })'),
          ...(await recordRun(app, [
            { type: 'perpendicular', segments: [segment(0, 0, 0, 2), segment(0, 0, 2, 4)], vary: [[0], [0]] },
          ])),
        };
      });
    },
    () => {
      const slfm = inferredFiller();
      const prepare = 'document.querySelector("#infer").dispatchEvent(new MouseEvent("click"));';
      return withApp(
        slfm,
        async (app) => {
          const inferred = await strandCounts(app);
          const run = await recordRun(app, [
            { type: 'specificLength', segments: [segment(1, 0, 0, 2)], vary: [[0]], param: 30 },
          ]);
          constructed[1] = {
            name: 'a run on a design with inferred strands, after pressing Infer',
            slfm,
            strandsBefore: inferred,
            ...run,
            strandsAfter: await strandCounts(app),
          };
        },
        prepare,
      );
    },
    async () => {
      const slfm = await customTrapezoid(session);
      await withApp(slfm, async (app) => {
        constructed[2] = {
          name: 'a template that starts on a 50 px side is drawn at the scale of side 0, the start edge in the unused pattern editor',
          slfm,
          ...(await recordRun(app, [
            { type: 'specificLength', segments: [segment(0, 0, 0, 1)], vary: [[0]], param: 30 },
          ])),
        };
      });
    },
  ];
  await forEachParallel(jobs, 4, (job) => job());
  return { runs, constructed, refused, handles };
};
export default scenario;
