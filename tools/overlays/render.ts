// Draws Cathedral in 3D as the camera of its photo saw the paper, for the line between the two on the home page.
//
//   node tools/overlays/render.ts                                  what the page shows, into src/site/home
//   node tools/overlays/render.ts out.png '{"below":0}' [...]      single pictures. The JSON is what to change of SCENE.

import { writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { dev } from 'astro';
import sharp from 'sharp';
import type { PaperScene } from './paperScene.ts';

/** The camera is what `npm run overlays` finds, and height, light and colors are measured in the photo. */
const SCENE: PaperScene = {
  design: 'cathedral_colored',
  size: { width: 1600, height: 1200 },
  matrix: [
    ...([0.08332508098613041, -0.9414243785007806, 585.646129355954] as const),
    ...([0.5829043493621332, 0.1758864798679188, -418.3581169894346] as const),
    ...([-0.0002604545839678232, -0.00007198436316546905, 1] as const),
  ],
  height: 24,
  below: 130,
  thickness: 0.7,
  lamp: { around: 4.1887902047863905, up: 0.94, share: 0.75 },
  lampSpread: 0.3,
  papers: {
    '#00BCD4': [0.12324038828604628, 0.5682935115797901, 0.7391647211277209],
    '#512DA8': [0.08414711455748146, 0.0707123530753654, 0.20997338949491484],
    '#F44336': [0.6939608690853486, 0.05492600489922623, 0.0713492580927697],
  },
  brightness: 0.85,
  contrast: 0.45,
  wide: 2880,
  passes: 1024,
};

/** Those of the photos. A browser takes the one that its screen needs. */
const WIDTHS = [800, 1280, 1920, 2880];

const server = await dev({
  logLevel: 'error',
  server: { port: 4391 },
  vite: { server: { fs: { strict: false } } },
});
const browser = await chromium.launch({ args: ['--enable-gpu'] });
try {
  const page = await browser.newPage();
  await page.goto(`http://localhost:${server.address.port}/404.html`, { waitUntil: 'networkidle' });
  const draw = async (changes: Partial<PaperScene>): Promise<Buffer> => {
    const file = await page.evaluate(
      async (scene) => {
        // The address is one of the server, and not of this file.
        const { draw: drawn } = await import('/tools/overlays/paperScene.ts' as string);
        return drawn(scene) as Promise<string>;
      },
      { ...SCENE, ...changes },
    );
    return Buffer.from(file.slice(file.indexOf(',') + 1), 'base64');
  };
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i += 2) {
    await writeFile(args[i] ?? '', await draw(JSON.parse(args[i + 1] ?? '{}')));
    console.log(args[i]);
  }
  if (args.length === 0) {
    const png = await draw({});
    await Promise.all(
      WIDTHS.map(async (width) => {
        const file = `src/site/home/cathedral-3d-${width}.avif`;
        // Thin edges in color need their colors at full size, and with 8 bits, soft shade gets steps.
        const { size } = await sharp(png)
          .resize({ width })
          .avif({ quality: 60, chromaSubsampling: '4:4:4', bitdepth: 10, effort: 5 })
          .toFile(file);
        console.log(`${file}  ${Math.round(size / 1000)} kB`);
      }),
    );
  }
} finally {
  await browser.close();
  await server.stop();
}
