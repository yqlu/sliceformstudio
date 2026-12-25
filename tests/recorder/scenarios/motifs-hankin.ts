// Hankin motifs. Rays are paired greedily with many ties, so the order of the strands and which end is the
// start are part of the result.
import type { DesignName, LegacyApp } from '../harness.ts';
import type { Scenario } from '../scenario.ts';
import { openEditorPage, recordPalette, type TileInput } from './pattern-editor.ts';

const ANGLES = [0, 15, 30, 45, 60, 72.5, 90];
const OFFSETS = [-0.3, 0, 0.17];

const CONSTRUCTED: { about: string; input: TileInput }[] = [
  ...[3, 4, 5, 6, 7, 8, 10, 12].map((sides) => ({ about: 'regular', input: { sides } })),
  { about: 'rhombus 60', input: { lengths: '', angles: '[60,120,60,120]' } },
  { about: 'rhombus 72', input: { lengths: '', angles: '[72,108,72,108]' } },
  { about: 'rhombus 36', input: { lengths: '', angles: '[36,144,36,144]' } },
  { about: 'kite', input: { lengths: '[1.618034,1,1,1.618034]', angles: '[72,144,72,72]' } },
  { about: 'dart, concave', input: { lengths: '[1.618034,1,1,1.618034]', angles: '[36,216,36,72]' } },
  { about: 'concave hexagon', input: { lengths: '', angles: '[72,72,216,72,72,216]' } },
  {
    about: 'L shape, concave with unequal sides',
    input: { lengths: '[2,1,1,1,1,2]', angles: '[90,90,270,90,90,90]' },
  },
  { about: 'rectangle', input: { lengths: '[2,1,2,1]', angles: '' } },
  { about: 'trapezoid', input: { lengths: '[2,1,1,1]', angles: '[60,120,120,60]' } },
  { about: 'four different corners', input: { lengths: '[2,1.414214,1,1]', angles: '[45,135,90,90]' } },
];

const DESIGNS: DesignName[] = [
  'starter/57',
  'starter/kitesdarts',
  'starter/812filler',
  'gallery/altair',
  'gallery/girih_i',
  'gallery/lucky_7',
  'gallery/medallion',
  'gallery/strata',
];

interface Case {
  angle: number;
  offset: number;
  /** "Hankin inference incomplete." when the rays could not all be paired. The tile then has no strands. */
  errors: string[];
  strands: unknown[];
}

const RECORD = `window.recordHankin = ({ tile, angles, offsets }) => {
  editor.act({ do: 'open', tile });
  editor.act({ do: 'motif', name: 'Hankin' });
  const cases = [];
  recorder.list(angles, (angle) =>
    recorder.list(offsets, (offset) => {
      patternSlider1.setValue(angle);
      patternSlider2.setValue(offset);
      const errors = editor.attempt(patternUpdate);
      const shown = [patternSlider1.getValue(), patternSlider2.getValue()];
      if (shown[0] !== angle || shown[1] !== offset) throw new Error('The sliders show ' + shown);
      cases.push({ angle, offset, errors, strands: editor.strands(editor.tile()) });
    }),
  );
  editor.act({ do: 'close' });
  const t = assembleSVGDrawer.palettePolygons[tile];
  return { polygonID: t.polygonID, vertices: editor.vertices(t), cases };
};`;

const scenario: Scenario = async (session) => {
  const record = async (app: LegacyApp) => {
    await app.run(RECORD);
    const count = await app.read<number>('assembleSVGDrawer.palettePolygons.length');
    const tiles = [];
    for (let tile = 0; tile < count; tile++) {
      const { cases, ...rest } = await app.read<{ polygonID: number; vertices: unknown; cases: Case[] }>(
        `recordHankin(${JSON.stringify({ tile, angles: ANGLES, offsets: OFFSETS })})`,
      );
      tiles.push({
        ...rest,
        cases: cases.map(({ errors, ...drawn }) => (errors.length > 0 ? { ...drawn, errors } : drawn)),
      });
    }
    await app.close();
    return tiles;
  };

  const page = await openEditorPage(session, { tiles: CONSTRUCTED.map(({ input }) => input) });
  const { slfm } = await recordPalette(page);
  const tiles = (await record(page)).map((tile, i) => ({ ...CONSTRUCTED[i], ...tile }));
  const palettes = [];
  for (const design of DESIGNS) {
    palettes.push({ design, tiles: await record(await openEditorPage(session, { design })) });
  }
  return { constructed: { slfm, tiles }, palettes };
};

export default scenario;
