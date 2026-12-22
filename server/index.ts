import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { WebSocketServer } from 'ws';
import type { ToClient } from '../src/multiplayer/protocol';
import { Room, cleanLook, cleanText, type Conn, type Member } from './rooms';

const PORT = Number(process.env.PORT ?? 8787), HOST = process.env.HOST ?? '127.0.0.1', ROOT = resolve(process.env.STATIC ?? 'dist'), MAX_ROOMS = 200;
const rooms = new Map<string, Room>();
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.json': 'application/json' };

/** Serves the built game too, so one process can host everything. */
const http = createServer(async (q, r) => {
  try {
    const path = decodeURIComponent(new URL(q.url ?? '/', 'http://x').pathname), file = resolve(join(ROOT, normalize(path === '/' ? '/index.html' : path)));
    if (!file.startsWith(ROOT + sep) || !(await stat(file)).isFile()) throw new Error('missing');
    r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff' }); r.end(await readFile(file));
  } catch { r.writeHead(404); r.end('Not found'); }
});
const wss = new WebSocketServer({ server: http, maxPayload: 8192 });
wss.on('connection', (ws) => {
  let room: Room | null = null, me: Member | null = null, budget = 60, alive = true;
  const conn: Conn = { send: (m: ToClient) => { if (ws.readyState === 1 && ws.bufferedAmount < 4e6) ws.send(JSON.stringify(m)); } };
  const refill = setInterval(() => { budget = Math.min(90, budget + 40); }, 1000), beat = setInterval(() => { if (!alive) ws.terminate(); alive = false; ws.ping(); }, 15000);
  ws.on('pong', () => { alive = true; });
  conn.send({ t: 'hello', rooms: rooms.size });
  ws.on('message', (raw) => {
    if (--budget < 0) return;
    let m: Record<string, unknown>; try { m = JSON.parse(String(raw)); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (!me && (m.t === 'create' || m.t === 'join')) {
      if (m.t === 'create') { if (rooms.size >= MAX_ROOMS) { conn.send({ t: 'error', message: 'This server is full.' }); return; } room = new Room(cleanText(m.company, 28), (c) => rooms.has(c)); rooms.set(room.code, room); } else room = rooms.get(cleanText(m.code, 8).toUpperCase()) ?? null;
      if (!room) { conn.send({ t: 'error', message: 'No room has that code.' }); return; }
      const got = room.join(conn, cleanText(m.name, 20), (cleanText(m.role, 12) || 'engineer') as 'engineer', cleanLook(m.look), cleanText(m.token, 64) || undefined);
      if (typeof got === 'string') { conn.send({ t: 'error', message: got }); room = null; } else me = got;
      return;
    }
    if (!me || !room) return;
    if (m.t === 'cmd') room.command(me, m.c); else if (m.t === 'pose') room.pose(me, m.p as Record<string, unknown>); else if (m.t === 'chat') { const text = cleanText(m.text, 160); if (text) room.all({ t: 'chat', who: me.name, text }); }
  });
  ws.on('error', () => ws.terminate());
  ws.on('close', () => { clearInterval(refill); clearInterval(beat); if (room && me && me.conn === conn) room.leave(me, Date.now()); });
});
let last = Date.now();
setInterval(() => { const now = Date.now(), dt = Math.min(1, (now - last) / 1000); last = now; for (const [c, r] of rooms) { r.tick(dt, now); if (r.emptyAt && now - r.emptyAt > 600_000) rooms.delete(c); } }, 100);
http.listen(PORT, HOST, () => console.log(`GLITCHNET server on http://${HOST}:${PORT}`));
