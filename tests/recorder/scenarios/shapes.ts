// The two dialogs that add a tile to the palette, and the test for a regular polygon that decides
// whether Star, Rosette and Extended Rosette are offered.
import { corpusText, type DesignName, type LegacyApp } from '../harness.ts';
import type { Scenario } from '../scenario.ts';

/** What was typed into the "Side lengths" and "Interior angles" fields. */
interface TypedTile {
  about: string;
  lengths: string;
  angles: string;
}

const TYPED: TypedTile[] = [
  { about: 'both fields, equilateral', lengths: '[1,1,1,1]', angles: '[60,120,60,120]' },
  { about: 'lengths only: all angles are equal', lengths: '[1,1,1,1,1]', angles: '' },
  { about: 'lengths only, unequal: a rectangle', lengths: '[2,1,2,1]', angles: '' },
  { about: 'angles only: all lengths are 1', lengths: '', angles: '[72,108,72,108]' },
  { about: 'unequal sides: a trapezoid', lengths: '[2,1,1,1]', angles: '[60,120,120,60]' },
  { about: 'four different angles', lengths: '[2,1.414214,1,1]', angles: '[45,135,90,90]' },
  { about: 'kite with rounded lengths', lengths: '[1.618,1,1,1.618]', angles: '[72,144,72,72]' },
  { about: 'dart, concave', lengths: '[1.618,1,1,1.618]', angles: '[36,216,36,72]' },
  { about: 'concave hexagon', lengths: '', angles: '[72,72,216,72,72,216]' },
  { about: 'a corner of 180 degrees', lengths: '[1,1,1,2,1]', angles: '[180,90,90,90,90]' },
  { about: 'rounded angles', lengths: '', angles: '[128.57,128.57,128.57,128.57,128.57,128.57,128.57]' },
  { about: 'angles add up to 0.5 degrees too much', lengths: '', angles: '[90.5,90,90,90]' },
  { about: 'angles add up to 0.6 degrees too much', lengths: '', angles: '[90.6,90,90,90]' },
  { about: 'misses closing by 2 px', lengths: '[1,1,1,1.04]', angles: '[90,90,90,90]' },
  { about: 'misses closing by 2 px in x and in y', lengths: '[1,1,1.04,1.04]', angles: '[90,90,90,90]' },
  { about: 'misses closing by 3 px', lengths: '[1,1,1,1.06]', angles: '[90,90,90,90]' },
  { about: 'sides of 50 and 50.75 px', lengths: '[1,1.015,1,1.015]', angles: '[90,90,90,90]' },
  { about: 'sides of 50 and 51.5 px', lengths: '[1,1.03,1,1.03]', angles: '[90,90,90,90]' },
  { about: 'both fields blank', lengths: '', angles: '' },
  { about: 'lengths are not JSON', lengths: '1,1,1,1', angles: '' },
  { about: 'angles are only a space', lengths: '[1,1,1,1]', angles: ' ' },
  { about: 'lengths are not an array', lengths: '4', angles: '' },
  { about: 'angles are not an array', lengths: '', angles: '{"0":60}' },
  { about: 'two lengths', lengths: '[1,1]', angles: '' },
  { about: 'two angles', lengths: '', angles: '[90,90]' },
  { about: 'a length in quotes', lengths: '[1,"1",1]', angles: '' },
  { about: 'an infinite length', lengths: '[1,1e999,1]', angles: '' },
  { about: 'an angle in quotes', lengths: '', angles: '[60,"60",60]' },
  { about: 'a length of 0', lengths: '[1,0,1]', angles: '' },
  { about: 'a negative length', lengths: '[1,-1,1]', angles: '' },
  { about: 'an angle of 0', lengths: '', angles: '[0,90,90]' },
  { about: 'an angle of 360', lengths: '', angles: '[360,90,90]' },
  { about: 'more lengths than angles', lengths: '[1,1,1,1]', angles: '[60,60,60]' },
  { about: 'angles do not add up', lengths: '[1,1,1,1]', angles: '[90,90,90,80]' },
  { about: 'lengths do not close', lengths: '[1,2,3,4]', angles: '' },
  { about: 'both arrays wrong: angles are checked first', lengths: '[1,-1,1]', angles: '[60,60]' },
];

const DESIGNS: DesignName[] = ['starter/57', 'starter/altair', 'gallery/lucky_7'];

const SHAPE = `window.shape = (tile) => ({
  vertices: recorder.list(tile.vertices, (v) => [v.x, v.y, v.angle]),
  edges: recorder.list(tile.edges, (e) => ({ ends: [e.ends[0], e.ends[1]], length: e.length })),
  isRegular: isRegularPolygon(tile.vertices),
});`;

const LAST_TILE = 'shape(assembleSVGDrawer.palettePolygons[assembleSVGDrawer.palettePolygons.length - 1])';

async function addTyped(app: LegacyApp, typed: TypedTile) {
  const before = await app.read<number>('assembleSVGDrawer.palettePolygons.length');
  await app.run(
    '$("#sidelengths").val(args.lengths); $("#interiorAngles").val(args.angles); addToLineupManualClick();',
    typed,
  );
  const alerts = await app.read<string[]>(
    'recorder.list($(".bootbox .bootbox-body"), (node) => node.textContent)',
  );
  const added = (await app.read<number>('assembleSVGDrawer.palettePolygons.length')) - before;
  if (alerts.length + added !== 1) throw new Error(`${typed.about}: ${added} tiles, ${alerts.length} alerts`);
  if (added === 1) return { ...typed, shape: await app.read<object>(LAST_TILE) };
  await app.run('bootbox.hideAll();');
  await app.page.waitForFunction('$(".bootbox").length === 0');
  return { ...typed, alert: alerts[0] };
}

const scenario: Scenario = async (session) => {
  const app = await session.open();
  await app.run(`${SHAPE} $("#customTile").click();`);

  const regular = [];
  for (let sides = 3; sides <= 18; sides++) {
    await app.run('sideNumberSlider.setValue(args); addToLineupClick();', sides);
    regular.push({ sides, shape: await app.read<object>(LAST_TILE) });
  }

  const typed = [];
  for (const input of TYPED) typed.push(await addTyped(app, input));
  await app.close();

  const palettes = [];
  for (const design of DESIGNS) {
    const page = await session.open();
    await page.load(corpusText(design));
    await page.run(SHAPE);
    palettes.push({
      design,
      tiles: await page.read<object[]>(
        `recorder.list(assembleSVGDrawer.palettePolygons, (tile) => ({
          polygonID: tile.polygonID,
          vertices: shape(tile).vertices,
          isRegular: shape(tile).isRegular,
        }))`,
      ),
    });
    await page.close();
  }
  return { regular, typed, palettes };
};

export default scenario;
