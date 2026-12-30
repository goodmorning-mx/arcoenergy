import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = fileURLToPath(new URL('.', import.meta.url));
const distDir = resolve(process.env.PWA_DIST_DIR || join(scriptDir, '..', 'dist'));
const host = process.env.PWA_PREVIEW_HOST || '127.0.0.1';
const port = Number(process.env.PWA_PREVIEW_PORT || 4182);
const contentTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.webmanifest', 'application/manifest+json'],
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.webp', 'image/webp'],
  ['.png', 'image/png'],
  ['.woff2', 'font/woff2'],
]);

const server = createServer(async (request, response) => {
  const url = new URL(request.url || '/', `http://${host}:${port}`);
  if (url.pathname === '/app') {
    response.writeHead(308, { Location: `/app/${url.search}` });
    response.end();
    return;
  }
  if (!url.pathname.startsWith('/app/')) {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Abre la PWA en /app/.');
    return;
  }

  const relativePath = decodeURIComponent(url.pathname.slice('/app/'.length));
  const filePath = resolve(distDir, relativePath || 'index.html');
  if (filePath !== distDir && !filePath.startsWith(`${distDir}/`)) {
    response.writeHead(403);
    response.end();
    return;
  }

  let fileInfo;
  try {
    fileInfo = await stat(filePath);
  } catch {
    fileInfo = null;
  }
  const isAppRoute = !extname(relativePath);
  const servedPath = fileInfo?.isFile() ? filePath : isAppRoute ? join(distDir, 'index.html') : null;
  if (!servedPath) {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('No se encontró el recurso local de la PWA.');
    return;
  }

  response.writeHead(200, {
    'Content-Type': contentTypes.get(extname(servedPath)) || 'application/octet-stream',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  createReadStream(servedPath).pipe(response);
});

server.listen(port, host, () => {
  console.log(`ArcoEnergy PWA local: http://${host}:${port}/app/?demo=1`);
  console.log(`Build servido desde ${distDir}; prueba DEMO local sin ngrok.`);
});
