import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import type { WebSocket } from 'ws';
import type { ClientMsg, ServerMsg } from '../shared/protocol.ts';
import type { EventKind } from '../shared/content.ts';
import { Lobby } from './lobby.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
// bundled: dist/server.js + dist/public; from source (tsx): server/ + ../dist/public
const PUBLIC = resolve(process.env.PUBLIC_DIR ?? (existsSync(join(here, 'public')) ? join(here, 'public') : join(here, '..', 'dist', 'public')));
const PORT = Number(process.env.PORT ?? 3000);
const MIN_PLAYERS = Number(process.env.MIN_PLAYERS ?? 2);
const PREP = process.env.PREP_TIME ? Number(process.env.PREP_TIME) : undefined;

const EV_FIRST = process.env.EVENT_FIRST ? Number(process.env.EVENT_FIRST) : undefined;
const EV_ONLY = process.env.EVENT_ONLY as EventKind | undefined; // debugging: only this event, e.g. EVENT_ONLY=blackout
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon', '.map': 'application/json',
};

const http = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://x');
    let rel = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
    if (rel === '' || rel.endsWith('/')) rel += 'index.html';
    const file = resolve(PUBLIC, rel);
    if (!file.startsWith(PUBLIC + sep) && file !== PUBLIC) { res.writeHead(403).end('Forbidden'); return; }
    const st = await stat(file);
    if (!st.isFile()) throw new Error('nf');
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
  }
});

const lobby = new Lobby(MIN_PLAYERS, { prep: PREP, events: { first: EV_FIRST, only: EV_ONLY } });
const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 4096 });
let nextId = 1;

wss.on('connection', (ws: WebSocket) => {
  const id = nextId++;
  let alive = true;
  ws.on('pong', () => { alive = true; });
  const hb = setInterval(() => { if (!alive) { ws.terminate(); return; } alive = false; ws.ping(); }, 15000);
  lobby.connect({
    id,
    send: (m: ServerMsg) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)); },
    close: () => ws.close(),
  });
  ws.on('message', (data) => {
    try { lobby.handle(id, JSON.parse(data.toString()) as ClientMsg); } catch { /* ignore malformed */ }
  });
  ws.on('close', () => { clearInterval(hb); lobby.disconnect(id); });
});

http.listen(PORT, () => console.log(`Murder in Osiedle Dywizjonu 303: http://localhost:${PORT}  (min players ${MIN_PLAYERS})`));
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => { lobby.shutdown(); process.exit(0); });
