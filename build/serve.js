// Serves www/ at http://localhost:9000 (set PORT to change the port).
//
//   node build/serve.js         serve the existing build
//   node build/serve.js --dev   make a development build, and rebuild when public/ changes

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { build, DEST, PUBLIC } from './build.js';

const PORT = process.env.PORT || 9000;

const TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.slfm': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function readFile(url) {
  try {
    const { pathname } = new URL(url, 'http://localhost');
    const file = path.join(DEST, decodeURIComponent(pathname), pathname.endsWith('/') ? 'index.html' : '');
    if (!file.startsWith(DEST + path.sep)) return null;
    return { body: fs.readFileSync(file), type: TYPES[path.extname(file)] || 'application/octet-stream' };
  } catch {
    return null;
  }
}

async function rebuild() {
  try {
    await build({ dev: true });
  } catch (err) {
    console.error(err); // keep serving, so that the mistake can be fixed and saved again
  }
}

if (process.argv.includes('--dev')) {
  await rebuild();
  let timer;
  let queue = Promise.resolve();
  fs.watch(PUBLIC, { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => { queue = queue.then(rebuild); }, 100);
  });
} else if (!fs.existsSync(DEST)) {
  console.error('www/ does not exist. Run "npm run build" first.');
  process.exit(1);
}

http.createServer((req, res) => {
  const found = readFile(req.url);
  const { body, type } = found || readFile('/404.html') || { body: 'Not found', type: 'text/plain' };
  res.writeHead(found ? 200 : 404, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}).listen(PORT, 'localhost', () => console.log(`Serving www/ at http://localhost:${PORT}`));
