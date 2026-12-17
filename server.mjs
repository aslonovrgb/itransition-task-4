import { randomBytes } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

import { createGameHandler } from './lib/game-request.mjs';
import { parseGameSecret } from './lib/round.mjs';

const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? 4174);
const publicPath = resolve(fileURLToPath(new URL('./public', import.meta.url)));
const siteRoot = await realpath(publicPath);
const secret = process.env.GAME_TOKEN_SECRET;
const game = createGameHandler(secret === undefined ? randomBytes(32) : parseGameSecret(secret));

const contentTypes = {
  '.avif': 'image/avif',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.mp4': 'video/mp4',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

async function staticResponse(url, method) {
  if (method !== 'GET' && method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  }

  try {
    const relativePath = decodeURIComponent(url.pathname.slice(1)) || 'index.html';
    const filePath = resolve(siteRoot, relativePath);
    if (!filePath.startsWith(siteRoot + sep)) return new Response('Not found', { status: 404 });

    const resolvedPath = await realpath(filePath);
    if (!resolvedPath.startsWith(siteRoot + sep)) return new Response('Not found', { status: 404 });

    const body = await readFile(resolvedPath);
    const contentType = contentTypes[extname(resolvedPath)] ?? 'application/octet-stream';
    return new Response(method === 'HEAD' ? null : body, {
      headers: { 'Content-Type': contentType, 'Content-Length': String(body.length) },
    });
  } catch (error) {
    if (error instanceof URIError) return new Response('Bad request', { status: 400 });
    if (['ENOENT', 'ENOTDIR', 'EISDIR'].includes(error.code)) {
      return new Response('Not found', { status: 404 });
    }
    throw error;
  }
}

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost');
    let result;
    if (url.pathname === '/api/game') {
      const options = { method: request.method, headers: request.headers };
      if (request.method === 'POST') {
        options.body = Readable.toWeb(request);
        options.duplex = 'half';
      }
      result = await game(new Request(url, options));
    } else {
      result = await staticResponse(url, request.method);
    }

    response.writeHead(result.status, Object.fromEntries(result.headers));
    response.end(result.body ? Buffer.from(await result.arrayBuffer()) : undefined);
  } catch (error) {
    console.error('Task 4 request failed.', error.message);
    if (response.headersSent) response.destroy();
    else {
      response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Internal server error');
    }
  }
});

server.listen(port, host, () => {
  console.log(`Task 4: http://${host}:${server.address().port}`);
});
