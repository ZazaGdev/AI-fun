import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const PORT = Number(process.env.AFTERGLOW_PORT ?? 5220);
export const ORIGIN = `http://localhost:${PORT}`;
export const GAME = '/a/b/game/';

export const DIST = resolve(fileURLToPath(new URL('..', import.meta.url)), process.env.AFTERGLOW_DIST || 'dist');
const built = join(DIST, 'index.html');

// The build as a page of its own under a subfolder, and at / inside a locked frame. No CORS headers, as a plain host would send none.
export async function serve() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, ORIGIN);
    const html = (body) => response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(body);
    if (url.pathname === '/') {
      const lock = url.searchParams.has('lock');
      const words = ['check', 'lock'].filter((word) => url.searchParams.has(word));
      const src = `${GAME}${words.length ? `#${words.join('&')}` : ''}`;
      return html(`<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><title>Afterglow in a frame</title><style>html,body{margin:0;height:100%}iframe{border:0;width:100%;height:100%;display:block}</style><iframe sandbox="allow-scripts${lock ? ' allow-pointer-lock' : ''}" src="${src}"></iframe>`);
    }
    if (url.pathname !== GAME && url.pathname !== `${GAME}index.html`) return response.writeHead(404).end('Not here. The game is at /a/b/game/ and the framed page at /.');
    try {
      return html(await readFile(built));
    } catch {
      return response.writeHead(500).end('No build. Run npm run build first.');
    }
  });
  await new Promise((done, failed) => {
    server.once('error', (error) => failed(new Error(`Port ${PORT} is taken (${error.code}). Stop what holds it or set AFTERGLOW_PORT to a free one.`)));
    server.listen(PORT, 'localhost', done);
  });
  return server;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await serve();
  console.log(`${ORIGIN}/ (in a locked frame), ${ORIGIN}/?lock (with the mouse lock allowed), ${ORIGIN}${GAME} (by itself). Ctrl+C stops.`);
}
