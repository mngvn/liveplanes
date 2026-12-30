/**
 * liveplanes on a plain Node server: the aircraft relay, and the app itself
 * when it has been built.
 *
 * The same relay as planes-worker.js, for anywhere that runs Node: a free
 * web-service host, or a computer or Raspberry Pi at home (where nothing
 * counts requests at all, and a home connection is never mistaken for a
 * crowd of scrapers). No dependencies:
 *
 *   node relay/node-server.js            # listens on $PORT, or 8787
 *
 * If there is a built app beside it (`npm run build` puts one in dist/), it
 * is served at the same address, so the whole thing is one process.
 *
 * Answers are gzipped when the browser accepts it, which takes each one from
 * about 15 KB to about 3 KB; a stream (`?stream=1`) is gzipped as it goes. Set ALLOWED_ORIGINS
 * (e.g. https://mngvn.github.io) to accept requests only from your own site.
 */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { constants, createGzip, gzipSync } from 'node:zlib';
import relay from './planes-worker.js';

const port = Number(process.env.PORT) || 8787;
const env = Object.fromEntries(
  ['ALLOWED_ORIGINS', 'FLYITALYADSB_KEY', 'ADSB_LOL_KEY'].map((name) => [name, (process.env[name] ?? '').trim()]),
);

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const serveApp = existsSync(join(DIST, 'index.html'));
const RELAYED = /^\/(planes|find|emergencies|weather)(\/|\?|$)/;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.map': 'application/json',
};

/** A file of the built app, or the app's page for any other address. */
async function serveFile(req, res) {
  let path;
  try {
    path = normalize(decodeURIComponent(new URL(req.url ?? '/', 'http://app.local').pathname));
  } catch {
    path = '/';
  }
  let file = join(DIST, path);
  // Nothing outside the built app, whatever the address says.
  if (!file.startsWith(DIST) || file.endsWith(sep) || !TYPES[extname(file)]) file = join(DIST, 'index.html');
  let body;
  try {
    body = await readFile(file);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Not found');
    return;
  }
  const type = TYPES[extname(file)];
  const out = {
    'content-type': type,
    'x-content-type-options': 'nosniff',
    // Built assets carry a hash of their contents in their name.
    'cache-control': file.includes(`${sep}assets${sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache',
    vary: 'Accept-Encoding',
  };
  if (/\bgzip\b/.test(String(req.headers['accept-encoding'] ?? '')) && !/font|png/.test(type)) {
    body = gzipSync(body);
    out['content-encoding'] = 'gzip';
  }
  out['content-length'] = String(body.length);
  res.writeHead(200, out);
  res.end(req.method === 'HEAD' ? undefined : body);
}

const server = http.createServer(async (req, res) => {
  try {
    if (serveApp && (req.method === 'GET' || req.method === 'HEAD') && !RELAYED.test(req.url ?? '/')) {
      await serveFile(req, res);
      return;
    }
    const headers = req.headers.origin ? { origin: req.headers.origin } : {};
    const request = new Request(new URL(req.url ?? '/', 'http://relay.local'), { method: req.method, headers });
    const response = await relay.fetch(request, env);
    const out = Object.fromEntries(response.headers);
    const gzip = /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''));
    if (gzip) out.vary = out.vary ? `${out.vary}, Accept-Encoding` : 'Accept-Encoding';

    // A stream is passed on an event at a time, for as long as the page
    // listens; when the page goes, the relay is told to stop asking the feed.
    if (response.body && (response.headers.get('content-type') ?? '').startsWith('text/event-stream')) {
      const reader = response.body.getReader();
      res.on('close', () => void reader.cancel().catch(() => undefined));
      // Each event is flushed as it is written, or it would sit in the
      // compressor until enough had gathered behind it.
      const zip = gzip ? createGzip({ flush: constants.Z_SYNC_FLUSH }) : null;
      if (zip) {
        out['content-encoding'] = 'gzip';
        zip.pipe(res);
      }
      res.writeHead(response.status, out);
      for (;;) {
        const { done, value } = await reader.read();
        if (done || res.destroyed) break;
        (zip ?? res).write(value);
      }
      (zip ?? res).end();
      return;
    }

    let body = Buffer.from(await response.arrayBuffer());
    if (gzip && body.length > 1024) {
      body = gzipSync(body);
      out['content-encoding'] = 'gzip';
    }
    out['content-length'] = String(body.length);
    res.writeHead(response.status, out);
    res.end(body);
  } catch (err) {
    if (res.headersSent) res.destroy();
    else {
      res.writeHead(500, { 'content-type': 'text/plain' });
      res.end('relay error');
    }
    console.error(err);
  }
});

server.listen(port, () => console.log(`liveplanes ${serveApp ? 'app and ' : ''}aircraft relay on http://localhost:${port}`));
