// Drives the built legacy app and saves what it computes, as the reference for the new one.
//
//   npm run legacy:build
//   npm run record                         every design and scenario, into tests/recordings/
//   npm run record -- --only gallery/strata
//   npm run record -- --only scenarios/paint
//   npm run record -- --out some/folder    write elsewhere, for example to compare two runs
//
// Never edit a recording by hand to make a test pass.

import { readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  corpusNames,
  corpusText,
  type DesignName,
  forEachParallel,
  ROOT,
  type Session,
  startSession,
  writeRecording,
} from './harness.ts';
import type { Scenario } from './scenario.ts';

const { values } = parseArgs({
  options: { only: { type: 'string' }, out: { type: 'string' }, jobs: { type: 'string', default: '6' } },
});
const out = resolve(ROOT, values.out ?? 'tests/recordings');
const wanted = (name: string) =>
  values.only === undefined || name === values.only || name.startsWith(`${values.only}/`);

async function recordDesign(session: Session, name: DesignName): Promise<void> {
  const app = await session.open();
  try {
    await app.load(corpusText(name));
    const design = await app.read<object>('recorder.design()');
    await app.openStripView();
    const traced = await app.read<object>('recorder.traced()');
    const outlines = await app.read<unknown>('recorder.outlines()');
    writeRecording(out, `designs/${name}`, { ...design, traced, console: app.console });
    // Kept apart because they are large and only one test needs them.
    writeRecording(out, `outlines/${name}`, outlines);
  } catch (error) {
    throw new Error(`${name}: ${app.messages.join('\n')}`, { cause: error });
  } finally {
    await app.close();
  }
}

const scenarioFolder = join(ROOT, 'tests/recorder/scenarios');
const scenarios = await Promise.all(
  readdirSync(scenarioFolder)
    .filter((file) => file.endsWith('.ts'))
    .sort()
    .map(async (file) => {
      const module: { default: Scenario } = await import(
        new URL(`./scenarios/${file}`, import.meta.url).href
      );
      return { name: `scenarios/${file.slice(0, -'.ts'.length)}`, run: module.default };
    }),
);

const session = await startSession();
try {
  const jobs = [
    ...corpusNames().map((name) => ({ name: name as string, run: () => recordDesign(session, name) })),
    ...scenarios.map(({ name, run }) => ({
      name,
      run: async () => writeRecording(out, name, await run(session)),
    })),
  ].filter(({ name }) => wanted(name));
  if (jobs.length === 0) throw new Error(`Nothing is called ${values.only}`);
  await forEachParallel(jobs, Number(values.jobs), (job) => job.run());
} finally {
  await session.close();
}
