// Types, lint and unit tests, all at the same time. Only says something about what fails.
//
//   npm run check

import { exec } from 'node:child_process';

const CHECKS = ['typecheck:core', 'typecheck:app', 'typecheck:tests', 'lint', 'test'];

const run = (script: string): Promise<boolean> => {
  const start = performance.now();
  return new Promise((resolve) => {
    exec(`npm run ${script}`, { maxBuffer: 2 ** 28 }, (error, output, errors) => {
      const seconds = Math.round((performance.now() - start) / 1000);
      console.log(`${error ? 'FAILED' : 'ok    '} ${script}, ${seconds} s`);
      if (error) console.log(output, errors);
      resolve(!error);
    });
  });
};

const passed = await Promise.all(CHECKS.map(run));
process.exitCode = passed.every(Boolean) ? 0 : 1;
