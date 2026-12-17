import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { WebSocket } from 'ws';
import type { ServerMsg, Snapshot } from '../shared/protocol.ts';

const PORT = 3300 + Math.floor(Math.random() * 500);
let proc: ChildProcess;

test.before(async () => {
  proc = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], { env: { ...process.env, PORT: String(PORT), PREP_TIME: '1' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise<void>((res, rej) => { proc.stdout!.on('data', (d: Buffer) => { if (d.toString().includes('http://localhost')) res(); }); proc.on('exit', () => rej(new Error('server exited'))); });
});
test.after(() => { proc.kill(); });

class Client {
  ws: WebSocket; msgs: ServerMsg[] = [];
  constructor() { this.ws = new WebSocket(`ws://localhost:${PORT}/ws`); this.ws.on('message', (d) => this.msgs.push(JSON.parse(d.toString()) as ServerMsg)); }
  open() { return new Promise<void>((r) => this.ws.once('open', () => r())); }
  send(m: object) { this.ws.send(JSON.stringify(m)); }
  async until<T extends ServerMsg>(pred: (m: ServerMsg) => m is T, ms = 5000): Promise<T> {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { const m = this.msgs.find(pred); if (m) return m; await new Promise((r) => setTimeout(r, 20)); }
    throw new Error('timeout');
  }
}

test('serves the client and runs a lobby -> match -> snapshots flow over WebSocket', async () => {
  const res = await fetch(`http://localhost:${PORT}/`);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /Murder in Osiedle/);
  assert.equal((await fetch(`http://localhost:${PORT}/../package.json`)).status === 200, false);

  const a = new Client(), b = new Client();
  await Promise.all([a.open(), b.open()]);
  a.send({ t: 'join', name: 'Alice' }); b.send({ t: 'join', name: 'Bob' });
  const lobby = await a.until((m): m is Extract<ServerMsg, { t: 'lobby' }> => m.t === 'lobby' && m.players.length === 2);
  assert.notEqual(lobby.players[0].color, lobby.players[1].color, 'unique colours');
  a.send({ t: 'ready', v: true }); b.send({ t: 'ready', v: true });
  await a.until((m): m is Extract<ServerMsg, { t: 'lobby' }> => m.t === 'lobby' && m.countdown !== null);
  const start = await a.until((m): m is Extract<ServerMsg, { t: 'start' }> => m.t === 'start', 9000);
  assert.equal(start.roster.length, 2);
  // move right for half a second, snapshot must show progress and acks
  for (let i = 1; i <= 30; i++) { a.send({ t: 'in', seq: i, l: false, r: true, s: false, a: false, j: false, acts: [] }); await new Promise((r) => setTimeout(r, 33)); }
  const snaps = a.msgs.filter((m): m is Snapshot => m.t === 's');
  const last = snaps[snaps.length - 1];
  assert.ok(last.ack >= 8);
  assert.ok(last.you.x > snaps[0].you.x + 20);
  assert.equal(last.players.length, 1, 'only own floor is visible (fog of war)');
  a.ws.close(); b.ws.close();
});
