import { corpusText, type LegacyApp, type Session } from '../harness.ts';
import type { Scenario } from '../scenario.ts';

const DESIGN = 'starter/848';
const SQUARE = 4;
/** The octagon in the middle. It gets a star of its own, which its definition doesn't have. */
const OWN_STAR = { tile: 7, angle: 60, depth: 2 };

const PAGE_HELPERS = `
  const click = (selector) => document.querySelector(selector)
    .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
  const isElement = (value) => value instanceof Node;
  window.driver = {
    setInfer: (id) => {
      $('#patternInferSwitch').bootstrapSwitch('state', true);
      const index = _.findIndex(assembleSVGDrawer.palettePolygons, (t) => t.polygonID === id);
      assemblePaletteButtons.selectAll('a')[0][index]
        .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      patternSelectize.setValue(String(_.findIndex(patternOptions, (o) => o.name === 'Infer')));
      click('#confirmPattern');
    },
    /** What Confirm does to every copy, done to one. */
    setOwnStar: ({ tile, angle, depth }) => {
      const t = polylist[0].tiles[tile];
      d3.select(t.this).selectAll('path.pattern').remove();
      polygonAddPattern(t, makePatterns(patternOptions[0].generator(t, angle, depth)));
      t.patternParams = { index: '0', param1: angle, param2: depth };
      polygonAddPatternMetadata(t);
      drawPatterns(d3.select(t.this), {});
    },
    infer: () => click('#infer'),
    /**
     * Version 0.2 was written from November to December 2015 with this deepCustomizer call for the canvas.
     * Strands had no sections then, and files had no colorMap. An edge pointed straight at its partner's DOM
     * node, which was saved as null. Later versions of 0.2 also saved the palettes of all tilings the user had
     * looked at, by their number in the list of tilings.
     */
    write: (keepSections) => {
      const clone = _.cloneDeep(polylist, deepCustomizer(true));
      if (keepSections) {
        recorder.list(clone, (group, g) => { group.tiles = recorder.list(polylist[g].tiles, reduceCircularity); });
      } else {
        recorder.list(clone, (group) => recorder.list(group.tiles, (tile) =>
          {
            recorder.list(tile.patterns, (p) => { delete p.sections; });
            recorder.list(tile.edges, (edge) => { edge.joinedTo = null; });
          }));
      }
      const palette = recorder.list(assembleSVGDrawer.get(), reduceCircularity);
      if (!keepSections) {
        recorder.list(palette, (tile) => recorder.list(tile.patterns, (p) => { delete p.sections; }));
      }
      const p = getStripParameters();
      return JSON.stringify({
        polylist: clone,
        palette,
        ...(keepSections ? {} : { shapeOptions: { 1: palette }, shapeDropdown: '1' }),
        cropData: { vertices: [], cropMode: true },
        canvasTransform: assembleCanvas.datum().transform,
        version: 0.2,
        stripViewParams: {
          thickness: thicknessSlider.getValue(),
          extension: extensionSlider.getValue(),
          outline: $('#outlineToggle').bootstrapSwitch('state'),
          stripHeight: p.stripHeight,
          widthFactor: p.widthFactor,
          interSpacing: p.interSpacing,
          printHeight: p.printHeight,
          printWidth: p.printWidth,
        },
      }, (key, value) => (isElement(value) ? 'tag' : value));
    },
  };
`;

async function write(session: Session, keepSections: boolean): Promise<string> {
  const app = await session.open();
  await app.run(PAGE_HELPERS);
  await app.load(corpusText(DESIGN));
  await app.run('driver.setInfer(args);', SQUARE);
  await app.run('driver.setOwnStar(args);', OWN_STAR);
  await app.run('driver.infer();');
  const text = await app.read<string>(`driver.write(${keepSections})`);
  await app.close();
  return text;
}

async function trace(app: LegacyApp): Promise<object> {
  await app.openStripView();
  if (await app.read<boolean>("stripView.classed('active')"))
    return { traced: await app.read('recorder.traced()') };
  const error = app.messages.findLast((text) => text.startsWith('error'));
  return { stripViewFailed: error?.split('\n')[0] ?? null };
}

async function load(session: Session, input: string): Promise<object> {
  const app = await session.open();
  await app.load(input);
  const design = await app.read('recorder.design()');
  const placed = await app.read('recorder.placedStrands()');
  const savedText = await app.save();
  const result = await trace(app);
  await app.close();

  const again = await session.open();
  await again.load(savedText);
  const reloaded = { placed: await again.read('recorder.placedStrands()'), ...(await trace(again)) };
  await again.close();
  return { input, design, placed, ...result, saveAndReload: { savedText, ...reloaded } };
}

const scenario: Scenario = async (session) => ({
  derivedFrom: DESIGN,
  about:
    'The squares were inferred, and tile 7 has a star at 60 degrees where its definition has 78.8. Saving writes version 0.3, which loses both. withoutSections is what the app wrote in 2015. Loading does not work out the missing crossings of canvas tiles, so they are empty here and strip view fails. withSections has them in the file.',
  withoutSections: await load(session, await write(session, false)),
  withSections: await load(session, await write(session, true)),
});

export default scenario;
