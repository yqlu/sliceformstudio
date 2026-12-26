import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { globSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { PICTURES_PER_SECOND } from './hand.ts';

/** Playwright brings a small program along that can write WebM. */
function program(): string {
  const [browsers] = chromium.executablePath().split(/[\\/]chromium/);
  const [found] = globSync('ffmpeg-*/ffmpeg-*', { cwd: browsers }).map((file) => `${browsers}/${file}`);
  if (!found) throw new Error('Playwright can’t write clips yet: npx playwright install ffmpeg');
  return found;
}

/** Writes a clip from single pictures. Because it doesn't watch a clock, a slow computer makes the same clip as a fast one. */
export function film(file: string) {
  const options = [
    ['-loglevel', 'error', '-y'],
    ['-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', `${PICTURES_PER_SECOND}`, '-i', 'pipe:0'],
    // The size has to be even.
    ['-vf', 'crop=trunc(iw/2)*2:trunc(ih/2)*2:0:0', '-pix_fmt', 'yuv420p', '-an'],
    ['-c:v', 'libvpx-vp9', '-crf', '50', '-b:v', '0', '-deadline', 'good', '-cpu-used', '1', '-row-mt', '1'],
    // Without an id by chance, so that the same pictures always make the same file.
    ['-g', '250', '-fflags', '+bitexact', file],
  ];
  const writer = spawn(program(), options.flat(), { stdio: ['pipe', 'inherit', 'inherit'] });
  const isDone = once(writer, 'exit');
  return {
    async add(jpeg: Buffer): Promise<void> {
      if (!writer.stdin.write(jpeg)) await once(writer.stdin, 'drain');
    },
    async finish(): Promise<void> {
      writer.stdin.end();
      const [code] = await isDone;
      if (code !== 0) throw new Error(`${file} was not written`);
    },
  };
}
