// The deepest strands of a Rosette and an Extended Rosette, at every angle that the slider allows. The limit
// is a floor of a number that is whole at some angles. There the last bit of the browser's sine decides, so
// other browsers draw other strands. The app follows Chromium, which made this recording.
import type { Scenario } from '../scenario.ts';

/** The app makes regular tiles with up to 18 sides. Typed ones can have more. */
const SIDES = Array.from({ length: 22 }, (_, i) => i + 3);
const MOTIFS = ['Rosette', 'Extended Rosette'];

const RECORD = `window.recordLimits = ({ motif, sides }) => {
  const { parameters, generator } = _.find(patternOptions, { name: motif });
  const { min, max } = parameters[0].options(sides);
  const draw = regularPolygonPattern;
  // The generator lowers the depth it is given to the limit and passes it on to this function.
  regularPolygonPattern = (n, depth) => depth;
  const limits = [];
  for (let i = Math.floor(min * 100); i <= Math.ceil(max * 100); i++) {
    // What the slider makes of a value.
    const angle = Math.max(min, Math.min(max, Number((i / 100).toFixed(2))));
    const limit = generator({ vertices: _.range(sides) }, angle, Infinity);
    if (limits.length === 0 || _.last(limits)[1] !== limit) limits.push([angle, limit]);
  }
  regularPolygonPattern = draw;
  return limits;
};`;

const scenario: Scenario = async (session) => {
  const app = await session.open();
  await app.run(RECORD);
  const motifs = [];
  for (const motif of MOTIFS) {
    for (const sides of SIDES) {
      // From the angle in each pair up to the next one, the limit is the number behind it.
      const limits = await app.read<[number, number][]>(`recordLimits(${JSON.stringify({ motif, sides })})`);
      motifs.push({ motif, sides, limits });
    }
  }
  await app.close();
  return { motifs };
};

export default scenario;
