// Packs a folder of JPEGs into one sprite sheet, with CSS that shows each image
// at the full width of its .responsive-sprites container.

import fs from 'node:fs';
import path from 'node:path';
import jpeg from 'jpeg-js';

// Subfolders of public/images. Each becomes images/sprites/<folder>-sprite.jpg
// and css/<folder>-sprite.css.
export const SPRITE_FOLDERS = ['gallery-thumbs', 'starter', 'index-steps', 'docs', 'tutorial'];

const PADDING = 2;
const QUALITY = 90;

// Places images left to right in rows, tallest first, aiming for a square sheet.
function pack(images) {
  const area = images.reduce((sum, { width, height }) => sum + (width + PADDING) * (height + PADDING), 0);
  const maxWidth = Math.max(Math.ceil(Math.sqrt(area)), ...images.map(({ width }) => width));

  const sheet = { width: 0, height: 0 };
  let x = 0;
  let y = 0;
  let rowHeight = 0;
  for (const image of [...images].sort((a, b) => b.height - a.height)) {
    if (x + image.width > maxWidth) {
      x = 0;
      y += rowHeight + PADDING;
      rowHeight = 0;
    }
    Object.assign(image, { x, y });
    x += image.width + PADDING;
    rowHeight = Math.max(rowHeight, image.height);
    sheet.width = Math.max(sheet.width, image.x + image.width);
    sheet.height = Math.max(sheet.height, y + image.height);
  }
  return sheet;
}

function toCss(images, sheet) {
  const percent = (value, image) => `${(100 * value) / image.width}%`;
  const rules = images.map((image) => `img.icon-${image.name} {
  width: ${percent(sheet.width, image)};
  margin-top: ${percent(-image.y, image)};
  margin-bottom: ${percent(image.y + image.height - sheet.height, image)};
  margin-left: ${percent(-image.x, image)};
}`);
  return `.responsive-sprites { height: auto; overflow: hidden; }
.responsive-sprites > img { display: block; max-width: none; }
${rules.join('\n')}
`;
}

// Returns { jpg, css }, or null if the folder has no JPEGs.
export function buildSprite(folder) {
  const files = fs.existsSync(folder) ? fs.readdirSync(folder).filter((file) => file.endsWith('.jpg')) : [];
  if (!files.length) return null;

  const images = files.map((file) => ({
    name: path.basename(file, '.jpg'),
    ...jpeg.decode(fs.readFileSync(path.join(folder, file)), { maxMemoryUsageInMB: 2048 }),
  }));
  const sheet = pack(images);

  const pixels = Buffer.alloc(sheet.width * sheet.height * 4, 255);
  for (const { data, width, height, x, y } of images) {
    for (let row = 0; row < height; row++) {
      const start = row * width * 4;
      pixels.set(data.subarray(start, start + width * 4), ((y + row) * sheet.width + x) * 4);
    }
  }
  return {
    jpg: jpeg.encode({ data: pixels, ...sheet }, QUALITY).data,
    css: toCss(images, sheet),
  };
}
