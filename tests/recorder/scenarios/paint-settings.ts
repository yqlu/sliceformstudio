// Strip settings: what typing a value does, and what comes back from a saved file.

import { corpusText, type DesignName, type LegacyApp, type Session } from '../harness.ts';
import type { Step } from './paint.ts';

const SLIDERS = {
  thickness: 'thicknessSlider',
  extension: 'extensionSlider',
  stripHeight: 'stripHeight',
  widthFactor: 'widthFactor',
  interSpacing: 'interSpacing',
  printWidth: 'printWidth',
  printHeight: 'printHeight',
};
type Setting = keyof typeof SLIDERS;

/** `outlineWidths` are the stroke widths the strips on screen have, which the outline switch should decide. */
const STATE = `{
  settings: recorder.settings(),
  outlineWidths: _.uniq(recorder.list(document.querySelectorAll('#traceSvg path.strip'),
    (strip) => getComputedStyle(strip).strokeWidth)),
}`;

class SettingsSession {
  readonly steps: Step[] = [];
  private readonly session: Session;
  private readonly app: LegacyApp;

  private constructor(session: Session, app: LegacyApp) {
    this.session = session;
    this.app = app;
  }

  static async open(session: Session, design: DesignName): Promise<SettingsSession> {
    const user = new SettingsSession(session, await session.open());
    await user.app.load(corpusText(design));
    await user.record({ kind: 'open', design });
    return user;
  }

  private async record(action: Step['do'], app = this.app): Promise<void> {
    this.steps.push({ do: action, after: await app.read(STATE) });
  }

  async openStripView(): Promise<void> {
    await this.app.openStripView();
    await this.record({ kind: 'openStripView' });
  }

  /** Types into the field next to a slider and leaves it. The extension is typed in px of the cut strip. */
  async type(setting: Setting, text: string): Promise<void> {
    await this.app.run(`${SLIDERS[setting]}.sliderText.val(args).trigger('blur');`, text);
    await this.record({ kind: 'typeSetting', setting, text });
  }

  async toggleOutline(): Promise<void> {
    await this.app.run('$("#outlineToggle").bootstrapSwitch("toggleState");');
    await this.record({ kind: 'toggleOutline' });
  }

  /** Any mouse move over the list of painted strips ends like this. */
  async paintAndHover(): Promise<void> {
    await this.app.run(
      `traceCanvas.selectAll('.strip').node().dispatchEvent(new MouseEvent('click', { bubbles: true }));
       const row = document.querySelector('li.strip-table-li');
       row.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
       row.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));`,
    );
    await this.record({ kind: 'paintStripAndHoverItsRow', strip: [0, 0] });
  }

  /** Opens the file on a second, fresh page. Later steps go on with the first page. Returns the file. */
  async saveAndReopen(): Promise<string> {
    const file = await this.app.save();
    this.steps.push({ do: { kind: 'save' }, after: { file } });
    const fresh = await this.session.open();
    await fresh.load(file);
    await this.record({ kind: 'reopenSavedFile', page: 'fresh' }, fresh);
    await fresh.openStripView();
    await this.record({ kind: 'openStripView', page: 'fresh' }, fresh);
    await fresh.close();
    return file;
  }

  async openFile(file: string): Promise<void> {
    await this.app.load(file);
    await this.record({ kind: 'openFile', file });
  }

  async finish(): Promise<{ steps: readonly Step[] }> {
    await this.app.close();
    return { steps: this.steps };
  }
}

async function roundTrip(session: Session) {
  const user = await SettingsSession.open(session, 'starter/squares');
  await user.openStripView();
  await user.type('thickness', '7.5');
  await user.type('extension', '24');
  await user.type('widthFactor', '1.5');
  await user.type('stripHeight', '22');
  await user.type('interSpacing', '8');
  await user.type('printWidth', '1000');
  await user.type('printHeight', '750');
  await user.toggleOutline();
  await user.saveAndReopen();
  await user.paintAndHover();
  return user.finish();
}

/** The file keeps the zeros, but opening it leaves the page's own values. The outline switch is honoured. */
async function savedZeros(session: Session) {
  const user = await SettingsSession.open(session, 'starter/squares');
  await user.type('thickness', '0');
  await user.type('extension', '0');
  await user.type('interSpacing', '0');
  await user.type('printWidth', '0');
  await user.type('printHeight', '0');
  const file = await user.saveAndReopen();
  await user.type('thickness', '9');
  await user.type('interSpacing', '20');
  await user.openFile(file);
  return user.finish();
}

async function typedValues(session: Session) {
  const user = await SettingsSession.open(session, 'starter/squares');
  const values: readonly (readonly [Setting, readonly string[]])[] = [
    ['thickness', ['7.24', '7.25', '99', '-1', '6 px', 'wide']],
    ['widthFactor', ['1.25', '0', '9', '2']],
    ['extension', ['24', '25', '500', '-3']],
    ['stripHeight', ['22.5', '3', '80']],
    ['interSpacing', ['12.4', '-4', '51']],
    ['printWidth', ['1234', '99999']],
    ['printHeight', ['1238.6', '-10']],
  ];
  for (const [setting, texts] of values) for (const text of texts) await user.type(setting, text);
  return user.finish();
}

/** Files nobody saved from the app: values outside the sliders' ranges, and settings left out. */
async function unusualFiles(session: Session) {
  const user = await SettingsSession.open(session, 'starter/squares');
  const { stripViewParams: _, ...design } = JSON.parse(corpusText('starter/squares'));
  const file = (settings: object) => JSON.stringify({ ...design, stripViewParams: settings });
  await user.openFile(
    file({
      thickness: 20,
      extension: 2,
      outline: false,
      stripHeight: 3,
      widthFactor: 9,
      interSpacing: -5,
      printHeight: 12345,
      printWidth: 1500.7,
    }),
  );
  await user.openFile(file({ thickness: 6.25, stripHeight: 30 }));
  await user.openFile(JSON.stringify(design));
  return user.finish();
}

export default async function paintSettings(session: Session): Promise<unknown> {
  return {
    roundTrip: await roundTrip(session),
    savedZeros: await savedZeros(session),
    typedValues: await typedValues(session),
    unusualFiles: await unusualFiles(session),
  };
}
