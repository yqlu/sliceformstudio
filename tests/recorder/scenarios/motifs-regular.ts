// Star, Rosette and Extended Rosette on regular polygons: slider ranges, the depth that is really drawn,
// and the strands.
import type { Scenario } from '../scenario.ts';
import { openEditorPage, recordPalette } from './pattern-editor.ts';

const SIDES = Array.from({ length: 16 }, (_, i) => i + 3);
/** Strands are only recorded for these, to keep the file small. Depths are recorded for all of SIDES. */
const DRAWN_SIDES = [3, 4, 5, 6, 8, 9, 10, 12, 16, 18];
const MOTIFS = ['Star', 'Rosette', 'Extended Rosette'];

interface Options {
  value: number;
  min: number;
  max: number;
  step: number;
}

interface Drawing {
  /** The slider's value, which is rounded to its step but can also be the unrounded min or max. */
  angle: number;
  /** [depth on the slider, depth drawn]. The drawn depth is null if the generator failed. */
  depths: [number, number | null][];
  errors: string[];
  /** Strands by drawn depth. Every slider depth that draws the same depth gives the same strands. */
  strands: Record<string, unknown[]>;
}

const RECORD = `window.recordMotif = ({ angles }) => {
  const [first, second] = patternOptions[patternSelectize.items[0]].parameters;
  const n = editor.tile().vertices.length;
  const pick = (o) => _.pick(o, ['value', 'min', 'max', 'step']);
  const depth = second.options(n);
  const angle = first.options(n);
  const initial = [patternSlider1.getValue(), patternSlider2.getValue()];
  const drawings = recorder.list(angles, (at) => {
    const wanted = { default: initial[0], min: angle.min, max: angle.max, between: angle.min + 0.37 * (angle.max - angle.min) };
    const out = { angle: null, depths: [], errors: [], strands: {} };
    for (let d = depth.min; d <= depth.max; d++) {
      // Each slider redraws the tile by itself, and either redraw can fail for a combination nobody asked for.
      editor.attempt(() => patternSlider1.setValue(wanted[at]));
      editor.attempt(() => patternSlider2.setValue(d));
      const errors = editor.attempt(patternUpdate);
      out.angle = patternSlider1.getValue();
      if (patternSlider2.getValue() !== d) throw new Error('The depth slider did not reach ' + d);
      if (errors.length > 0) {
        out.depths.push([d, null]);
        if (!_.contains(out.errors, errors[0])) out.errors.push(errors[0]);
        continue;
      }
      const { start, end } = editor.tile().patterns[0];
      const drawn = (end.edge.index - start.edge.index + n) % n;
      out.depths.push([d, drawn]);
      const strands = editor.strands(editor.tile());
      if (out.strands[drawn] && !_.isEqual(out.strands[drawn], strands)) throw new Error('Same depth, other strands');
      out.strands[drawn] = strands;
    }
    return out;
  });
  return { angle: pick(angle), depth: pick(depth), initial, drawings };
};`;

/** Which drawn depths to keep. Large polygons get the shallowest, the default and the deepest ones. */
function keep(sides: number, position: string, drawnDepths: number[]): number[] {
  if (!DRAWN_SIDES.includes(sides)) return [];
  if (sides <= 8 || (sides <= 10 && position === 'default')) return drawnDepths;
  const last = drawnDepths.length - 1;
  const wanted = position === 'default' ? [0, 1, 2, last - 1, last] : [1, last];
  return drawnDepths.filter((_, i) => wanted.includes(i) || drawnDepths.length === 1);
}

const scenario: Scenario = async (session) => {
  const app = await openEditorPage(session, { tiles: SIDES.map((sides) => ({ sides })) });
  await app.run(RECORD);
  const { slfm, palette } = await recordPalette(app);
  const positions = ['default', 'min', 'max', 'between'];
  const motifs = [];
  for (const [tile, sides] of SIDES.entries()) {
    await app.run('editor.act({ do: "open", tile: args });', tile);
    for (const motif of MOTIFS) {
      await app.run('editor.act({ do: "motif", name: args });', motif);
      const recorded = await app.read<{
        angle: Options;
        depth: Options;
        initial: [number, number];
        drawings: Drawing[];
      }>(`recordMotif({ angles: ${JSON.stringify(positions)} })`);
      const drawings = recorded.drawings.map((drawing, i) => {
        const position = positions[i] ?? '';
        const kept = keep(sides, position, Object.keys(drawing.strands).map(Number));
        return {
          at: position,
          angle: drawing.angle,
          depths: drawing.depths,
          errors: drawing.errors.length > 0 ? drawing.errors : undefined,
          strands: kept.map((depth) => ({ drawnDepth: depth, strands: drawing.strands[depth] })),
        };
      });
      motifs.push({ sides, motif, ...recorded, drawings });
    }
    await app.run('editor.act({ do: "close" });');
  }
  await app.close();
  return { slfm, palette: palette.map((tile, i) => ({ sides: SIDES[i], ...tile })), motifs };
};

export default scenario;
