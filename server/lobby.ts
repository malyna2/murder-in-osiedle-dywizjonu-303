import { BOT_NAMES, MAX_BOTS } from '../shared/content.ts';
import { CHAT_MAX, MAX_PLAYERS, NAME_MAX, PLAYER_COLORS, START_COUNTDOWN } from '../shared/constants.ts';
import type { Mode } from '../shared/constants.ts';
import type { ClientMsg, LobbyPlayer, ServerMsg } from '../shared/protocol.ts';
import { Match } from './match.ts';

export interface Conn { id: number; send: (m: ServerMsg) => void; close: () => void }
interface Client {
  conn: Conn; name: string; color: number; ready: boolean; joined: boolean; inMatch: boolean; order: number;
  lastMsg: number; budget: number;
}

/** The single shared lobby: nickname, colour, ready, chat, countdown, and one running match at a time. */
export class Lobby {
  private clients = new Map<number, Client>();
  private match: Match | null = null;
  private countdown: number | null = null;
  private cdTimer: ReturnType<typeof setInterval> | null = null;
  private order = 0;
  private mode: Mode = 'ffa';
  private bots = 0;
  constructor(private minPlayers = 2, private matchOpts: { prep?: number; seed?: number; events?: import('./events.ts').EventOptions } = {}) {}

  connect(conn: Conn): void {
    this.clients.set(conn.id, { conn, name: '', color: -1, ready: false, joined: false, inMatch: false, order: this.order++, lastMsg: 0, budget: 60 });
    conn.send({ t: 'welcome', id: conn.id });
  }

  disconnect(id: number): void {
    const c = this.clients.get(id);
    if (!c) return;
    this.clients.delete(id);
    if (c.inMatch) this.match?.disconnect(id);
    this.afterChange();
  }

  private freeColor(pref = -1): number {
    const used = new Set([...this.clients.values()].filter((c) => c.joined).map((c) => c.color));
    if (pref >= 0 && pref < PLAYER_COLORS.length && !used.has(pref)) return pref;
    for (let i = 0; i < PLAYER_COLORS.length; i++) if (!used.has(i)) return i;
    return Math.floor(Math.random() * PLAYER_COLORS.length);
  }

  handle(id: number, msg: ClientMsg): void {
    const c = this.clients.get(id);
    if (!c || typeof msg !== 'object' || msg === null) return;
    // simple flood guard: 60 msg/s burst, refill 120/s
    const now = Date.now();
    c.budget = Math.min(120, c.budget + ((now - c.lastMsg) / 1000) * 120); c.lastMsg = now;
    if (--c.budget < 0) return;

    switch (msg.t) {
      case 'join': {
        if (c.joined) return;
        const name = String(msg.name ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, NAME_MAX) || `Гравець${c.order + 1}`;
        c.name = name; c.joined = true; c.color = this.freeColor();
        this.afterChange();
        break;
      }
      case 'color': {
        if (!c.joined || c.inMatch) return;
        const taken = [...this.clients.values()].some((o) => o !== c && o.joined && o.color === msg.color);
        if (!taken && Number.isInteger(msg.color) && msg.color >= 0 && msg.color < PLAYER_COLORS.length) { c.color = msg.color; this.afterChange(); }
        break;
      }
      case 'ready':
        if (!c.joined || c.inMatch || this.match) return;
        c.ready = !!msg.v; this.afterChange();
        break;
      case 'start':
        if (!c.joined || c.inMatch || this.match || c.conn.id !== this.hostId()) return;
        this.beginCountdown();
        break;
      case 'mode':
        if (!c.joined || c.inMatch || this.match || this.countdown !== null || c.conn.id !== this.hostId()) return;
        if (msg.mode === 'ffa' || msg.mode === '2v2') { this.mode = msg.mode; for (const o of this.clients.values()) o.ready = false; this.afterChange(); }
        break;
      case 'bots':
        if (!c.joined || c.inMatch || this.match || this.countdown !== null || c.conn.id !== this.hostId()) return;
        this.bots = Math.max(0, Math.min(MAX_BOTS, Math.floor(Number(msg.n) || 0))); this.afterChange();
        break;
      case 'chat': {
        if (!c.joined) return;
        const text = String(msg.text ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, CHAT_MAX);
        if (!text) return;
        for (const o of this.clients.values()) if (o.joined) o.conn.send({ t: 'chat', from: c.name, color: c.color, text });
        break;
      }
      case 'in':
        if (c.inMatch && this.match) this.match.input(id, msg);
        break;
    }
  }

  private hostId(): number {
    const waiting = [...this.clients.values()].filter((c) => c.joined && !c.inMatch).sort((a, b) => a.order - b.order);
    return waiting[0]?.conn.id ?? -1;
  }

  /** Players needed to start: exactly 4 for 2v2. */
  private need(): number { return this.mode === '2v2' ? 4 : this.minPlayers; }

  /** Bots fill the empty seats: up to 7 in free-for-all, up to 4 seats in 2v2. */
  private botSeats(humans: number): number { return Math.max(0, Math.min(this.bots, (this.mode === '2v2' ? 4 : MAX_PLAYERS) - humans)); }

  private waiting(): Client[] {
    return [...this.clients.values()].filter((c) => c.joined && !c.inMatch).sort((a, b) => a.order - b.order);
  }

  private afterChange(): void {
    if (!this.match) {
      const w = this.waiting();
      const allReady = w.length + this.botSeats(w.length) >= this.need() && w.every((c) => c.ready);
      if (allReady && this.countdown === null) this.beginCountdown();
      else if (this.countdown !== null && w.length + this.botSeats(w.length) < this.need()) this.cancelCountdown();
      else if (this.countdown !== null && !allReady && !this.hostForced) this.cancelCountdown();
    }
    this.broadcastLobby();
  }

  private hostForced = false;

  private beginCountdown(): void {
    if (this.match || this.countdown !== null) return;
    if (this.waiting().length + this.botSeats(this.waiting().length) < this.need()) { const c = this.clients.get(this.hostId()); c?.conn.send({ t: 'err', msg: this.mode === '2v2' ? 'Для 2 на 2 потрібно 4 гравці в лобі.' : 'Замало гравців.' }); return; }
    this.hostForced = !this.waiting().every((c) => c.ready);
    this.countdown = START_COUNTDOWN;
    this.broadcastLobby();
    this.cdTimer = setInterval(() => {
      if (this.countdown === null) return;
      this.countdown -= 1;
      if (this.countdown <= 0) { this.cancelCountdown(false); this.startMatch(); } else this.broadcastLobby();
    }, 1000);
  }

  private cancelCountdown(broadcast = true): void {
    if (this.cdTimer) clearInterval(this.cdTimer);
    this.cdTimer = null; this.countdown = null; this.hostForced = false;
    if (broadcast) this.broadcastLobby();
  }

  private startMatch(): void {
    const w = this.waiting().slice(0, this.mode === '2v2' ? 4 : MAX_PLAYERS);
    const nb = this.botSeats(w.length);
    if (w.length + nb < this.need()) { this.broadcastLobby(); return; }
    for (const c of w) { c.inMatch = true; c.ready = false; }
    this.match = new Match(
      [...w.map((c) => ({ id: c.conn.id, name: c.name, color: c.color, send: (m: ServerMsg) => c.conn.send(m) as void, bot: false })),
        ...this.botParts(w.map((c) => c.color), nb)],
      { ...this.matchOpts, teams: this.mode === '2v2', onEnd: () => setTimeout(() => this.endMatch(), 0) },
    );
    this.match.start();
    this.broadcastLobby();
  }

  private botParts(used: number[], n: number): { id: number; name: string; color: number; send: () => void; bot: true }[] {
    const free = PLAYER_COLORS.map((_, i) => i).filter((i) => !used.includes(i));
    return Array.from({ length: n }, (_, i) => ({ id: 1000 + i, name: BOT_NAMES[i % BOT_NAMES.length], color: free[i % free.length] ?? i, send: () => {}, bot: true as const }));
  }

  private endMatch(): void {
    this.match?.stop();
    this.match = null;
    for (const c of this.clients.values()) { c.inMatch = false; c.ready = false; }
    this.broadcastLobby();
  }

  private broadcastLobby(): void {
    const players: LobbyPlayer[] = [...this.clients.values()].filter((c) => c.joined).sort((a, b) => a.order - b.order)
      .map((c) => ({ id: c.conn.id, name: c.name, color: c.color, ready: c.ready, state: c.inMatch ? 'match' : 'lobby' }));
    const msg: ServerMsg = { t: 'lobby', players, hostId: this.hostId(), inMatch: !!this.match, countdown: this.countdown, mode: this.mode, bots: this.bots };
    for (const c of this.clients.values()) c.conn.send(msg);
  }

  shutdown(): void { this.match?.stop(); this.cancelCountdown(false); }
}
