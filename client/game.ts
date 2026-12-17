import { EVENT_DEFS, itemInfo, RARITY_NAMES } from '../shared/content.ts';
import type { EventKind } from '../shared/content.ts';
import { CAR_W, CORRIDOR_W, DT, PLAYER_COLORS, ROOM_W, VIEW_W, floorsFor } from '../shared/constants.ts';
import { freshMove, stepMove } from '../shared/physics.ts';
import type { MoveState } from '../shared/physics.ts';
import type { Act, ClientMsg, FxEvent, RosterEntry, Snapshot } from '../shared/protocol.ts';
import { GameAudio } from './audio.ts';
import { Fx } from './fx.ts';
import { drawFrame } from './render.ts';
import type { DrawPlayer, Frame } from './render.ts';

interface Pending { seq: number; l: boolean; r: boolean; s: boolean; j: boolean }
interface Stamped { s: Snapshot; at: number }
const INTERP_MS = 100;

const boundsOf = (loc: string): [number, number] => (loc[0] === 'c' ? [12, CORRIDOR_W - 12] : loc[0] === 'r' ? [12, ROOM_W - 12] : [12, CAR_W - 12]);

/** Client-side game state: interpolation of other entities, prediction of our own movement, effects and sounds. */
export class ClientGame {
  roster = new Map<number, { name: string; color: number; floor: number; team: number }>();
  meId = 0;
  snaps: Stamped[] = [];
  latest: Snapshot | null = null;
  fx = new Fx();
  keys = new Set<string>();
  pressed: Act[] = [];
  mouseDown = false;
  private tapJ = false; // a tap shorter than one 30 Hz tick still counts as one tick of Space (jump)
  private tapA = false; // same for a quick left click
  seq = 0;
  pending: Pending[] = [];
  me: MoveState & { f: 1 | -1; loc: string } = { ...freshMove(), f: 1, loc: '' };
  floors = 3;
  private prevX = 0; // our x one 30 Hz tick ago: the picture is interpolated between ticks so walking is smooth at any frame rate
  private frameDt = 1 / 60;
  private walk = new Map<number, { x: number; phase: number; speed: number }>();
  elevPos = 1;
  private acc = 0; private time = 0;
  private lastLoc = '';
  private stepDist = new Map<number, { x: number; d: number }>();
  private swing = new Map<number, number>();
  private hurt = new Map<number, number>();
  private prevAlive = true;
  private alarmT = 0;
  private searchSfx = 0;
  banner = ''; private bannerT = 0;
  send: (m: ClientMsg) => void = () => {};
  onEnd: () => void = () => {};

  constructor(public audio: GameAudio, roster: RosterEntry[], meId: number) {
    this.meId = meId;
    for (const r of roster) this.roster.set(r.id, { name: r.name, color: r.color, floor: r.floor, team: r.team });
    this.floors = floorsFor(roster.length);
  }

  // ---------- input ----------
  keyDown(code: string, repeat: boolean): void {
    this.keys.add(code);
    if (repeat) return;
    if (code === 'Space') this.tapJ = true;
    const map: Record<string, Act> = {
      KeyE: 'e', KeyW: 'w', ArrowUp: 'w', KeyS: 's', ArrowDown: 's', KeyQ: 'q', KeyF: 'f', KeyB: 'b', KeyH: 'h', KeyU: 'u', KeyG: 'g', KeyT: 't', KeyR: 'r',
      KeyZ: 'z', KeyX: 'x', KeyC: 'c', KeyV: 'v',
    };
    if (map[code]) this.pressed.push(map[code]);
    const m = /^(Digit|Numpad)([1-9])$/.exec(code);
    if (m) this.pressed.push(m[2] as Act);
  }
  keyUp(code: string): void { this.keys.delete(code); }
  private held() {
    const k = this.keys;
    return { l: k.has('KeyA') || k.has('ArrowLeft'), r: k.has('KeyD') || k.has('ArrowRight'), s: k.has('ShiftLeft') || k.has('ShiftRight'), a: this.mouseDown || this.tapA, j: k.has('Space') || this.tapJ };
  }

  /** One fixed 30 Hz input frame: predict locally and send to the server. */
  private inputTick(): void {
    if (!this.latest) return;
    const h = this.held();
    this.tapA = false; this.tapJ = false;
    const acts = this.pressed.splice(0, 4);
    const seq = ++this.seq;
    this.send({ t: 'in', seq, l: h.l, r: h.r, s: h.s, a: h.a, j: h.j, acts });
    if (this.latest.you.alive) {
      const [mn, mx] = boundsOf(this.me.loc);
      this.prevX = this.me.x;
      const wasAir = this.me.z > 0; const vz0 = this.me.vz;
      stepMove(this.me, h, mn, mx);
      if (!wasAir && this.me.vz > 0 && vz0 <= 0) this.audio.play('jump', 0, 1);
      else if (wasAir && this.me.z <= 0) this.audio.play('land', 0, 1);
      if (h.r && !h.l && this.me.lock <= 0) this.me.f = 1; else if (h.l && !h.r && this.me.lock <= 0) this.me.f = -1;
      this.pending.push({ seq, l: h.l, r: h.r, s: h.s, j: h.j });
      if (this.pending.length > 90) this.pending.shift();
    }
  }

  // ---------- snapshots ----------
  onSnapshot(s: Snapshot): void {
    const now = performance.now();
    const y = s.you;
    if (this.lastLoc !== y.loc || !this.latest) {
      this.fx.clear(); this.snaps = []; this.pending = []; this.stepDist.clear();
      this.lastLoc = y.loc;
      this.me = { spd: y.spd, x: y.x, z: y.z, vz: y.vz, kb: y.kb, lock: y.lock, stam: y.stam, exh: y.exh, rd: y.rd, f: y.f, loc: y.loc };
      this.elevPos = s.elev.pos; this.prevX = y.x; this.walk.clear();
    }
    this.snaps.push({ s, at: now });
    if (this.snaps.length > 12) this.snaps.shift();
    this.latest = s;
    // reconcile own movement (the interpolation start moves with the correction, so there is no visible jump)
    const oldX = this.me.x;
    this.me.loc = y.loc;
    this.me.x = y.x; this.me.z = y.z; this.me.vz = y.vz; this.me.kb = y.kb; this.me.lock = y.lock; this.me.f = y.f;
    this.me.stam = y.stam; this.me.exh = y.exh; this.me.rd = y.rd; this.me.spd = y.spd;
    this.onEvent(s);
    this.pending = this.pending.filter((p) => p.seq > s.ack);
    if (y.alive) {
      const [mn, mx] = boundsOf(y.loc);
      for (const p of this.pending) stepMove(this.me, p, mn, mx);
    }
    this.prevX += this.me.x - oldX;
    for (const e of s.fx) this.handleFx(e, s);
    if (this.prevAlive && !y.alive) { this.fx.addShake(5); }
    this.prevAlive = y.alive;
    this.alarmT = y.alarm;
    this.searchSfx = y.search;
  }

  private dist(x: number): { vol: number; pan: number } {
    const cx = this.latest?.view.x ?? 0; const dx = x - cx;
    return { vol: Math.max(0.2, 1 - Math.abs(dx) / 420), pan: Math.max(-1, Math.min(1, dx / 200)) };
  }

  private handleFx(e: FxEvent, s: Snapshot): void {
    const a = this.audio; const fx = this.fx; const { vol, pan } = this.dist(e.x); const mine = e.id === this.meId;
    const inCar = s.view.loc === 'e';
    const floor = s.view.loc[0] === 'c' ? Number(s.view.loc.slice(1)) : -1;
    switch (e.k) {
      case 'swing': fx.swing(e.x, e.z, e.f ?? 1, e.w === 'sledge'); a.play('swing', vol, pan); this.swing.set(e.id ?? 0, 0.18); break;
      case 'shot':
        a.play(e.w === 'snowball' ? 'snow' : 'shot', vol, pan);
        if (e.w === 'snowball') fx.snow(e.x, e.z, 3);
        else { fx.muzzle(e.x, e.z); fx.shell(e.x, e.z, e.f ?? 1); fx.addShake(mine ? 2 : 1); fx.tracer(e.x, e.x + (e.f ?? 1) * 40, e.z); }
        this.swing.set(e.id ?? 0, 0.1); break;
      case 'empty': a.play('empty', vol, pan); break;
      case 'hit': {
        const n = e.n ?? 0; const dir = e.f ?? 1;
        if (e.w === 'snowball') { fx.snow(e.x, e.z, 8); a.play('snowHit', vol, pan); } else { fx.blood(e.x, e.z, dir, 8 + Math.min(10, n / 2)); a.play(n >= 18 ? 'bigHit' : 'hit', vol, pan); }
        fx.number(e.x, e.z + 8, String(n), n >= 18 ? '#ffd030' : '#ffffff');
        if (e.id !== undefined && e.id > 0) this.hurt.set(e.id, 0.25);
        fx.addShake(e.id === this.meId ? 4 : n >= 18 ? 3 : 1);
        break;
      }
      case 'metal': fx.sparks(e.x, e.z, e.f ?? 1, 8); a.play(e.v === 'wall' || e.w ? 'ricochet' : (e.n ?? 0) >= 20 ? 'bigHit' : 'metal', vol, pan); if ((e.n ?? 0) >= 20) { a.play('metal', vol, pan); fx.addShake(3); } break;
      case 'core': fx.sparks(e.x, e.z, 1, 8); fx.sparks(e.x, e.z, -1, 8); a.play('coreHit', vol, pan); fx.addShake(3); fx.number(e.x, e.z + 20, String(e.n ?? ''), '#ff9a30'); break;
      case 'plateBreak': fx.burst(e.x, e.z, 16, ['#9aa3b5', '#6a7080', '#ffe060'], 90, 70, 0.7, 2, 260); a.play('plateBreak', vol, pan); fx.addShake(4); break;
      case 'death': {
        const cols = ['#f0c8a0', '#3a3f55', '#c8202a', PLAYER_COLORS[this.roster.get(e.id ?? 0)?.color ?? 0] ?? '#fff'];
        fx.burst(e.x, e.z + 10, 36, cols, 100, 70, 0.9, 2, 260); a.play('death', vol, pan); fx.addShake(5); break;
      }
      case 'pickup': fx.sparkle(e.x, 0, '#ffe566'); if (mine) a.play('pickup'); else a.play('pickup', vol * 0.5, pan); break;
      case 'door': if (e.id === this.meId || e.v === 'elev' || e.v === 'exit') a.play(e.v === 'close' ? 'doorClose' : 'doorOpen', e.id === this.meId ? 1 : vol, pan); else a.play(e.v === 'close' ? 'doorClose' : 'doorOpen', vol * 0.7, pan); break;
      case 'search': a.play('search', mine ? 0.9 : vol * 0.6, pan); break;
      case 'searchDone': a.play('searchDone', vol, pan); fx.sparkle(e.x, 6, '#ffffff'); break;
      case 'heal': a.play('heal', mine ? 1 : vol * 0.6, pan); fx.sparkle(e.x, 8, '#6cf06c'); if ((e.n ?? 0) > 0) fx.number(e.x, 22, `+${e.n}`, '#6cf06c'); break;
      case 'gift': fx.confetti(e.x, 0); a.play('gift', vol, pan); break;
      case 'summon': fx.sparkle(e.x, 8, '#9affc0'); a.play('summon', vol, pan); break;
      case 'bite': a.play('bite', vol, pan); break;
      case 'place': fx.addShake(3); a.play('place', vol, pan); fx.burst(e.x, 4, 14, ['#9aa3b5', '#ffffff'], 50, 40, 0.5); break;
      case 'plate': a.play('plate', vol, pan); fx.sparks(e.x, 12, 1, 6); break;
      case 'coreDestroyed': a.play('coreDestroyed', 0.9); fx.addShake(6); { const r = this.roster.get(e.id ?? 0); if (r) this.showBanner(`База ${r.name} знищена!`); } break;
      case 'ding': { const near = floor === e.n; a.play('ding', near ? 0.9 : inCar ? 0.5 : 0.18); break; }
      case 'elevOpen': if (inCar || floor === e.n) a.play('elevOpen', 0.8); break;
      case 'elevClose': if (inCar || floor === e.n) a.play('elevClose', 0.8); break;
      case 'elevArrive': if (inCar) fx.addShake(1.5); break;
      case 'btn': a.play('btn', inCar ? 0.9 : 0.2); break;
      case 'boom': { const big = e.v === 'petard'; fx.burst(e.x, 6, big ? 26 : 16, e.v === 'flashbang' ? ['#ffffff', '#fff6b0'] : e.v === 'champagne' ? ['#fff8c0', '#ffe070', '#ffffff'] : ['#ffb030', '#ff6020', '#444'], 110, 80, 0.6, 2, 200); a.play(e.v === 'flashbang' ? 'flash' : e.v === 'champagne' ? 'pop' : 'boom', vol, pan); fx.addShake(big ? 5 : 2); break; }
      case 'trap': a.play(e.v === 'puddle' || e.v === 'peel' ? 'slip' : 'trap', vol, pan); fx.sparkle(e.x, 4, '#9ad8ff'); if (e.v === 'wire') this.showBanner('Розтяжка спрацювала!'); break;
      case 'locked': a.play('locked', vol, pan); if (mine) this.showBanner('Замкнено: потрібен ключ або ломик'); break;
      case 'unlock': a.play('unlock', vol, pan); if (mine) this.showBanner(e.v === 'key' ? 'Ключ підійшов!' : e.v === 'elev' ? 'Двері ліфта виламано!' : 'Замок зламано ломиком'); break;
      case 'parry': a.play('parry', vol, pan); fx.sparks(e.x, e.z, e.f ?? 1, 8); break;
      case 'use': a.play(e.v === 'trap' ? 'place' : 'use', mine ? 0.7 : vol * 0.5, pan); if (e.v !== 'trap') fx.sparkle(e.x, 10, '#c0ffc0'); break;
      case 'throw': a.play('swing', vol, pan); break;
      case 'chime': a.play('chime', 0.5); break;
      case 'ability': if (e.v === 'lights') { a.play('heal', 0.8); this.showBanner('Світло повернулось!'); } else if (e.v === 'santa') a.play('gift', vol * 0.6, pan); else if (e.v === 'midnight') { a.play('midnight', 0.7); this.showBanner('ОПІВНІЧ! Бази слабшають'); } else if (e.v === 'airdrop') { a.play('gift', 0.8); this.showBanner('AIRDROP на даху!'); } break;
    }
    void s;
  }

  private lastEv = '';
  /** Banners and sounds when an event starts, is announced or ends. */
  private onEvent(s: Snapshot): void {
    const key = s.ev ? `${s.ev.k}:${s.ev.st}` : '';
    if (key === this.lastEv) return;
    const prev = this.lastEv; this.lastEv = key;
    if (!s.ev) { if (prev.endsWith(':on')) this.showBanner('Подія закінчилась'); return; }
    const d = EVENT_DEFS[s.ev.k as EventKind]; if (!d) return;
    if (s.ev.st === 'warn') { this.showBanner(d.warn); this.audio.play(s.ev.k === 'flood' ? 'pipe' : 'tick', 0.6); return; }
    this.showBanner(d.on);
    this.audio.play(s.ev.k === 'blackout' ? 'blackout' : s.ev.k === 'stuck' ? 'stuck' : s.ev.k === 'flood' ? 'pipe' : 'midnight', 0.8);
    this.fx.addShake(s.ev.k === 'stuck' ? 5 : 2);
  }

  showBanner(t: string): void { this.banner = t; this.bannerT = 2.5; }

  // ---------- frame ----------
  update(dt: number, nowMs: number): void {
    this.time += dt; this.frameDt = dt;
    this.acc += Math.min(dt, 0.25);
    while (this.acc >= DT) { this.inputTick(); this.acc -= DT; }
    this.fx.update(dt);
    for (const m of [this.swing, this.hurt]) for (const [k, v] of m) { if (v - dt <= 0) m.delete(k); else m.set(k, v - dt); }
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) this.banner = ''; }
    if (this.alarmT > 0) { this.alarmT -= dt; if (Math.floor(this.time * 4) !== Math.floor((this.time - dt) * 4) && Math.floor(this.time * 4) % 2 === 0) this.audio.play('alarm', 0.7); }
    if (this.searchSfx > 0) this.searchSfx -= dt;
    const s = this.latest; if (!s) return;
    this.elevPos += (s.elev.pos - this.elevPos) * Math.min(1, dt * 14);
    // music + hum
    const inCar = s.view.loc === 'e';
    this.audio.setMusic(inCar ? 'car' : 'off');
    this.audio.setHum(inCar && s.elev.state === 'moving' ? 1 : 0);
    void nowMs;
  }

  /** Interpolated view of entities at (now - 100 ms). */
  private interpolated(nowMs: number): { players: DrawPlayer[]; pets: Snapshot['pets']; bullets: Snapshot['bullets']; items: Snapshot['items'] } {
    const latest = this.latest!;
    const t = nowMs - INTERP_MS;
    let a = this.snaps[0]; let b = this.snaps[this.snaps.length - 1];
    for (let i = 0; i < this.snaps.length - 1; i++) { if (this.snaps[i].at <= t && this.snaps[i + 1].at >= t) { a = this.snaps[i]; b = this.snaps[i + 1]; break; } }
    const k = a === b ? 1 : Math.min(1, Math.max(0, (t - a.at) / Math.max(1, b.at - a.at)));
    const lerp = (x0: number, x1: number): number => x0 + (x1 - x0) * k;
    const players: DrawPlayer[] = latest.players.map((p) => {
      const p0 = a.s.players.find((q) => q.id === p.id);
      const px = p0 ? lerp(p0.x, p.x) : p.x; const pz = p0 ? lerp(p0.z, p.z) : p.z;
      const mine = p.id === this.meId && latest.you.alive;
      const r = this.roster.get(p.id);
      const prev = this.stepDist.get(p.id);
      const x = mine ? this.visX() : px;
      // smoothed speed and walked distance drive the walking animation, so it never flickers on and off
      const w = this.walk.get(p.id) ?? { x, phase: 0, speed: 0 };
      const inst = Math.abs(x - w.x) / Math.max(0.001, this.frameDt);
      w.speed += (Math.min(160, inst) - w.speed) * 0.25; w.phase += Math.abs(x - w.x); w.x = x; this.walk.set(p.id, w);
      const moving = w.speed > 6;
      const dp: DrawPlayer = {
        ...p, x, z: mine ? this.me.z : pz, f: mine ? this.me.f : p.f,
        name: r?.name ?? '?', color: r?.color ?? 0, swingT: this.swing.get(p.id) ?? 0, hurtT: this.hurt.get(p.id) ?? 0, moving,
        phase: w.phase, speed: w.speed, team: r?.team ?? -1,
      };
      // footsteps by distance walked on the ground
      const st = prev ?? { x, d: 0 };
      if (dp.z === 0) { st.d += Math.abs(x - st.x); if (st.d > 15) { st.d = 0; const { vol, pan } = this.dist(x); this.audio.play(this.lastLoc[0] === 'r' ? 'stepRoom' : 'step', p.id === this.meId ? 0.6 : vol * 0.5, pan); } }
      st.x = x; this.stepDist.set(p.id, st);
      return dp;
    });
    const pets = latest.pets.map((p) => { const p0 = a.s.pets.find((q) => q.id === p.id); return p0 ? { ...p, x: lerp(p0.x, p.x), z: lerp(p0.z, p.z) } : p; });
    const bullets = latest.bullets.map((p) => { const p0 = a.s.bullets.find((q) => q.id === p.id); return p0 ? { ...p, x: lerp(p0.x, p.x) } : p; });
    const items = latest.items.map((p) => { const p0 = a.s.items.find((q) => q.id === p.id); return p0 ? { ...p, x: lerp(p0.x, p.x), z: lerp(p0.z, p.z) } : p; });
    return { players, pets, bullets, items };
  }

  private visX(): number {
    const k = Math.min(1, Math.max(0, this.acc / DT));
    return this.prevX + (this.me.x - this.prevX) * k;
  }

  private cameraX(): number {
    const s = this.latest!;
    const loc = s.view.loc;
    if (loc[0] === 'e') return 0;
    const width = loc[0] === 'c' ? CORRIDOR_W : ROOM_W;
    const fx = s.view.spec === null && s.you.alive ? this.visX() : s.view.x;
    return Math.round(Math.min(width - VIEW_W, Math.max(0, fx - VIEW_W / 2)) * 2) / 2;
  }

  private hint(): string {
    const s = this.latest!; const y = s.you; if (!y.alive) return '';
    const loc = s.view.loc;
    if (loc[0] === 'e') return s.elev.state === 'open' ? '[F] Вийти з ліфта' : 'Цифри 1–9: обери поверх';
    const t = y.tgt;
    if (!t) return y.canFort ? '[B] Укріпити базу (1 брухт)' : '';
    switch (t.k) {
      case 'item': { const i = itemInfo(t.v ?? ''); return `[E] ${i.name} (${RARITY_NAMES[i.rarity].toLowerCase()})${i.hint ? '  ' + i.hint : ''}`; }
      case 'furn': return '[F] Обшукати';
      case 'door': return loc[0] === 'r' ? '[F] Вийти' : '[F] Увійти';
      case 'shaft': return s.elev.state === 'open' && Math.round(s.elev.pos) === Number(loc.slice(1)) ? '[F] Зайти в ліфт' : '[F] Викликати ліфт   [W] вгору  [S] вниз';
    }
    return '';
  }

  draw(c: CanvasRenderingContext2D, nowMs: number): void {
    const s = this.latest;
    if (!s) return;
    const it = this.interpolated(nowMs);
    const frame: Frame = {
      snap: s, ...it, meId: this.meId, camX: this.cameraX(), time: this.time, fx: this.fx, roster: this.roster,
      hint: this.hint(), banner: this.banner, floors: this.floors, elevPos: this.elevPos,
    };
    drawFrame(c, frame);
  }
}

