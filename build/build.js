// Builds the static site in public/ into www/.
//
//   node build/build.js         production: one minified JS file per page, plus .gz files
//   node build/build.js --dev   JS files are left separate and unminified for debugging
//
// The templates were written for Harp, so this provides the few Harp features
// they use: layouts, partial(), and the metadata in public/_data.json.
//
// Third-party libraries are npm dependencies. A URL of the form
// vendor/<package>/<file> is served from public/vendor/ if the file is there,
// and otherwise from node_modules/<package>/<file>.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import less from 'less';
import MarkdownIt from 'markdown-it';
import pug from 'pug';
import { minify } from 'terser';
import { SPRITE_FOLDERS, buildSprite } from './sprites.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PUBLIC = path.join(ROOT, 'public');
export const DEST = path.join(ROOT, 'www');
const NODE_MODULES = path.join(ROOT, 'node_modules');

const SITE_NAME = 'Sliceform Studio';

// Files that are only referenced from inside third-party CSS.
const VENDOR_ASSETS = [
  ['font-awesome/fonts', 'vendor/font-awesome/fonts'],
  ['lightbox2/dist/images', 'images'], // lightbox.css ends up in /css, and uses ../images
];

// <!-- build:js /js/app.js--> ...tags... <!--endbuild-->
const BUNDLE = /<!--\s*build:(js|css) \/(\S+?)\s*-->([\s\S]*?)<!--\s*endbuild\s*-->/g;

const markdown = new MarkdownIt({ html: true });
const renderMarkdown = (text) => markdown.render(text);

function write(rel, content) {
  const file = path.join(DEST, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function copy(from, rel, filter) {
  if (fs.existsSync(from)) fs.cpSync(from, path.join(DEST, rel), { recursive: true, filter });
}

function sourcePath(url) {
  const rel = url.replace(/^\//, '');
  const local = path.join(PUBLIC, rel);
  if (!rel.startsWith('vendor/') || fs.existsSync(local)) return local;
  return path.join(NODE_MODULES, rel.slice('vendor/'.length));
}

function renderPage(name, data) {
  const locals = {
    name: SITE_NAME,
    ...data[name],
    current: { source: name },
    public: { _data: data },
    partial: (file) => render(file),
  };
  const render = (file) => pug.renderFile(path.join(PUBLIC, `${file}.jade`), {
    ...locals,
    basedir: PUBLIC,
    filters: { markdown: renderMarkdown, md: renderMarkdown },
  });
  locals.content = render(name);
  return render(locals.layout || '_layout');
}

// Returns null for a sprite stylesheet whose images are not available.
async function loadCss(url, sprites) {
  const sprite = path.basename(url).match(/^(.+)-sprite\.css$/)?.[1];
  if (sprites.has(sprite)) return sprites.get(sprite).css;

  const file = sourcePath(url);
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8');

  const lessFile = file.replace(/\.css$/, '.less');
  if (sprite && !fs.existsSync(lessFile)) return null;
  const { css } = await less.render(fs.readFileSync(lessFile, 'utf8'), {
    filename: lessFile,
    paths: [NODE_MODULES],
    math: 'always', // the stylesheets predate Less 4, which stopped evaluating bare a / b
  });
  return css;
}

async function loadMinifiedJs(url) {
  const { code } = await minify(fs.readFileSync(sourcePath(url), 'utf8'));
  return code;
}

export async function build({ dev = false } = {}) {
  const data = JSON.parse(fs.readFileSync(path.join(PUBLIC, '_data.json'), 'utf8'));
  const missingSprites = new Set();

  fs.rmSync(DEST, { recursive: true, force: true, maxRetries: 5 });

  const images = path.join(PUBLIC, 'images');
  const sprites = new Map();
  for (const folder of SPRITE_FOLDERS) {
    const sprite = buildSprite(path.join(images, folder));
    if (sprite) sprites.set(folder, sprite);
  }

  copy(path.join(PUBLIC, 'slfm_files'), 'slfm_files');
  copy(path.join(PUBLIC, '.htaccess'), '.htaccess');
  copy(images, 'images');
  for (const [from, to] of VENDOR_ASSETS) copy(path.join(NODE_MODULES, from), to);
  for (const [folder, { jpg }] of sprites) write(`images/sprites/${folder}-sprite.jpg`, jpg);
  if (dev) copy(path.join(PUBLIC, 'js'), 'js');

  // Most files are shared by several pages, so only process each one once.
  const cache = new Map();
  const once = (url, load) => {
    if (!cache.has(url)) cache.set(url, load(url, sprites));
    return cache.get(url);
  };

  async function bundle(type, dest, tags) {
    const urls = [...tags.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
    if (type === 'css') {
      const parts = await Promise.all(urls.map((url) => once(url, loadCss)));
      urls.filter((_, i) => parts[i] === null).forEach((url) => missingSprites.add(url));
      write(dest, parts.filter((part) => part !== null).join('\n'));
      return `<link rel="stylesheet" href="/${dest}">`;
    }
    if (dev) return tags;
    const parts = await Promise.all(urls.map((url) => once(url, loadMinifiedJs)));
    write(dest, parts.join('\n'));
    return `<script src="/${dest}"></script>`;
  }

  const pages = fs.readdirSync(PUBLIC)
    .filter((file) => file.endsWith('.jade') && !file.startsWith('_'))
    .map((file) => path.basename(file, '.jade'));

  await Promise.all(pages.map(async (page) => {
    let html = renderPage(page, data);
    for (const [block, type, dest, tags] of [...html.matchAll(BUNDLE)]) {
      const replacement = await bundle(type, dest, tags);
      html = html.replace(block, () => replacement);
    }
    for (const [, url] of html.matchAll(/(?:src|href)="\/?(vendor\/[^"]+)"/g)) {
      write(url, fs.readFileSync(sourcePath(url)));
    }
    write(`${page}.html`, html);
  }));

  if (!dev) {
    for (const dir of ['', 'js', 'css']) {
      for (const file of fs.readdirSync(path.join(DEST, dir))) {
        if (!/\.(html|js|css)$/.test(file)) continue;
        const rel = path.join(dir, file);
        write(`${rel}.gz`, zlib.gzipSync(fs.readFileSync(path.join(DEST, rel))));
      }
    }
  }

  console.log(`Built ${pages.length} pages into www/`);
  if (missingSprites.size) {
    console.warn(`Images are missing, so some pictures will not display (see README.md): ${[...missingSprites].join(', ')}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await build({ dev: process.argv.includes('--dev') });
}
