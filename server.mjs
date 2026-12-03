import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const port = 8766;
const files = {
  '/': 'text/html; charset=utf-8',
  '/index.html': 'text/html; charset=utf-8',
  '/style.css': 'text/css; charset=utf-8',
  '/app.js': 'text/javascript; charset=utf-8',
  '/assets/forest.png': 'image/png',
  '/assets/shadow.svg': 'image/svg+xml',
  ...Object.fromEntries(['bear','drowsy','sleep','hungry','bored','sick','joy','cookie','petting','syrup','playing'].map(name => ['/assets/' + name + '.png', 'image/png']))
};

createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  const type = files[path];
  if (!Object.hasOwn(files, path) || !['GET','HEAD'].includes(req.method)) {
    res.writeHead(404);
    res.end();
    return;
  }
  try {
    const file = await readFile(new URL('.' + (path === '/' ? '/index.html' : path), import.meta.url));
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache', 'Content-Length': file.length });
    res.end(req.method === 'HEAD' ? undefined : file);
  } catch {
    res.writeHead(500);
    res.end('Could not read the local file.');
  }
}).listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port));
