import {
  CAR_W, CORRIDOR_W, DOOR_HW, DOOR_XS, DT, PLATE_H, PLATE_W, CORE_HW, ROOM_W, SHAFT_W, VIEW_W, PLAYER_COLORS,
} from '../shared/constants.ts';
import { stepMove } from '../shared/physics.ts';
import type { MoveState, Solid } from '../shared/physics.ts';
import type { Act, ClientMsg, FxEvent, RosterEntry, Snapshot } from '../shared/protocol.ts';
import { GameAudio } from './audio.ts';
import { Fx } from './fx.ts';
import { drawFrame } from './render.ts';
import type { DrawPlayer, Frame } from './render.ts';

interface Pending { seq: number; l: boolean; r: boolean; j: boolean }
interface Stamped { s: Snapshot; at: number }
const INTERP_MS = 100;

const boundsOf = (loc: string): [number, number] => (loc[0] === 'c' ? [8, CORRIDOR_W - 8] : loc[0] === 'r' ? [8, ROOM_W - 8] : [10, CAR_W - 10]);

/** Client-side game state: interpolation of other entities, prediction of our own movement, effects and sounds. */
export class ClientGame {
  roster = new Map<number, { name: string; color: number; floor: number }>();
  meId = 0;
  snaps: Stamped[] = [];
  latest: Snapshot | null = null;
  fx = new Fx();
  keys = new Set<string>();
  pressed: Act[] = [];
  mouseDown = false;
  seq = 0;
  pending: Pending[] = [];
  me: MoveState & { f: 1 | -1; loc: string } = { x: 0, z: 0, vz: 0, kb: 0, lock: 0, f: 1, loc: '' };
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
    for (const r of roster) this.roster.set(r.id, { name: r.name, color: r.color, floor: r.floor });
  }

  // ---------- input ----------
  keyDown(code: string, repeat: boolean): void {
    this.keys.add(code);
    if (repeat) return;
    const map: Record<string, Act> = { KeyE: 'e', KeyQ: 'q', KeyF: 'f', KeyH: 'h', KeyX: 'x', Tab: 'x' };
    if (map[code]) this.pressed.push(map[code]);
    const m = /^(Digit|Numpad)([1-9])$/.exec(code);
    if (m) this.pressed.push(m[2] as Act);
  }
  keyUp(code: string): void { this.keys.delete(code); }
  private held() {
    const k = this.keys;
    return { l: k.has('KeyA') || k.has('ArrowLeft'), r: k.has('KeyD') || k.has('ArrowRight'), j: k.has('Space') || k.has('KeyW') || k.has('ArrowUp'), a: k.has('KeyJ') || this.mouseDown };
  }

  private solids(): Solid[] {
    const out: Solid[] = [];
    const s = this.latest; if (!s || this.me.loc[0] !== 'c') return out;
    for (const b of s.bases) {
      if (b.o === this.meId) continue;
      b.L.forEach((hp, i) => { if (hp > 0) { const x1 = b.x - CORE_HW - PLATE_W * i; out.push({ x0: x1 - PLATE_W, x1, h: PLATE_H }); } });
      b.R.forEach((hp, i) => { if (hp > 0) { const x0 = b.x + CORE_HW + PLATE_W * i; out.push({ x0, x1: x0 + PLATE_W, h: PLATE_H }); } });
    }
    return out;
  }

  /** One fixed 30 Hz input frame: predict locally and send to the server. */
  private inputTick(): void {
    if (!this.latest) return;
    const h = this.held();
    const acts = this.pressed.splice(0, 4);
    const seq = ++this.seq;
    this.send({ t: 'in', seq, l: h.l, r: h.r, j: h.j, a: h.a, acts });
    if (this.latest.you.alive) {
      const [mn, mx] = boundsOf(this.me.loc);
      const wasAir = this.me.z > 0; const vzBefore = this.me.vz;
      stepMove(this.me, h, this.solids(), mn, mx);
      if (h.r && !h.l && this.me.lock <= 0) this.me.f = 1; else if (h.l && !h.r && this.me.lock <= 0) this.me.f = -1;
      this.pending.push({ seq, l: h.l, r: h.r, j: h.j });
      if (this.pending.length > 90) this.pending.shift();
      if (vzBefore === 0 && this.me.vz > 0) this.audio.play('jump', 0.7);
      if (wasAir && this.me.z === 0) { this.audio.play('land', 0.7); this.fx.dust(this.me.x, 4); }
    }
  }

  // ---------- snapshots ----------
  onSnapshot(s: Snapshot): void {
    const now = performance.now();
    const y = s.you;
    if (this.lastLoc !== y.loc || !this.latest) {
      this.fx.clear(); this.snaps = []; this.pending = []; this.stepDist.clear();
      this.lastLoc = y.loc;
      this.me = { x: y.x, z: y.z, vz: y.vz, kb: y.kb, lock: y.lock, f: y.f, loc: y.loc };
    }
    this.snaps.push({ s, at: now });
    if (this.snaps.length > 12) this.snaps.shift();
    this.latest = s;
    // reconcile own movement
    this.me.loc = y.loc;
    this.me.x = y.x; this.me.z = y.z; this.me.vz = y.vz; this.me.kb = y.kb; this.me.lock = y.lock; this.me.f = y.f;
    this.pending = this.pending.filter((p) => p.seq > s.ack);
    if (y.alive) {
      const [mn, mx] = boundsOf(y.loc); const sol = this.solids();
      for (const p of this.pending) stepMove(this.me, p, sol, mn, mx);
    }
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
      case 'ability': if (e.v === 'santa') a.play('gift', vol * 0.6, pan); else if (e.v === 'midnight') { a.play('midnight', 0.7); this.showBanner('ОПІВНІЧ! Укріплення руйнуються'); } break;
      case 'jump': if (!mine) a.play('jump', vol * 0.5, pan); break;
      case 'land': if (!mine) { a.play('land', vol * 0.5, pan); fx.dust(e.x, 3); } break;
    }
    void s;
  }

  showBanner(t: string): void { this.banner = t; this.bannerT = 2.5; }

  // ---------- frame ----------
  update(dt: number, nowMs: number): void {
    this.time += dt;
    this.acc += Math.min(dt, 0.25);
    while (this.acc >= DT) { this.inputTick(); this.acc -= DT; }
    this.fx.update(dt);
    for (const m of [this.swing, this.hurt]) for (const [k, v] of m) { if (v - dt <= 0) m.delete(k); else m.set(k, v - dt); }
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) this.banner = ''; }
    if (this.alarmT > 0) { this.alarmT -= dt; if (Math.floor(this.time * 4) !== Math.floor((this.time - dt) * 4) && Math.floor(this.time * 4) % 2 === 0) this.audio.play('alarm', 0.7); }
    if (this.searchSfx > 0) this.searchSfx -= dt;
    const s = this.latest; if (!s) return;
    // music + hum
    const inCar = s.view.loc === 'e';
    this.audio.setMusic(inCar ? 'car' : 'off');
    this.audio.setHum(inCar && s.elev.state === 'moving' ? 1 : 0);
    void nowMs;
  }

  /** Interpolated view of entities at (now - 100 ms). */
  private interpolated(nowMs: number): { players: DrawPlayer[]; pets: Snapshot['pets']; bullets: Snapshot['bullets'] } {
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
      const x = mine ? this.me.x : px;
      const moving = !!prev && Math.abs(prev.x - x) > 0.05;
      const dp: DrawPlayer & { moving?: boolean } = {
        ...p, x, z: mine ? this.me.z : pz, f: mine ? this.me.f : p.f,
        name: r?.name ?? '?', color: r?.color ?? 0, swingT: this.swing.get(p.id) ?? 0, hurtT: this.hurt.get(p.id) ?? 0, moving,
      };
      // footsteps by distance walked on the ground
      const st = prev ?? { x, d: 0 };
      if (dp.z === 0) { st.d += Math.abs(x - st.x); if (st.d > 15) { st.d = 0; const { vol, pan } = this.dist(x); this.audio.play(this.lastLoc[0] === 'r' ? 'stepRoom' : 'step', p.id === this.meId ? 0.6 : vol * 0.5, pan); } }
      st.x = x; this.stepDist.set(p.id, st);
      return dp;
    });
    const pets = latest.pets.map((p) => { const p0 = a.s.pets.find((q) => q.id === p.id); return p0 ? { ...p, x: lerp(p0.x, p.x), z: lerp(p0.z, p.z) } : p; });
    const bullets = latest.bullets.map((p) => { const p0 = a.s.bullets.find((q) => q.id === p.id); return p0 ? { ...p, x: lerp(p0.x, p.x) } : p; });
    return { players, pets, bullets };
  }

  private cameraX(): number {
    const s = this.latest!;
    const loc = s.view.loc;
    if (loc[0] !== 'c') return 0;
    const fx = s.view.spec === null && s.you.alive ? this.me.x : s.view.x;
    return Math.round(Math.min(CORRIDOR_W - VIEW_W, Math.max(0, fx - VIEW_W / 2)));
  }

  private hint(): string {
    const s = this.latest!; const y = s.you; if (!y.alive) return '';
    const x = this.me.x; const loc = s.view.loc;
    if (loc[0] === 'c') {
      if (x < SHAFT_W + 6) return s.elev.state === 'open' && Math.round(s.elev.pos) === Number(loc.slice(1)) ? '[E] Зайти в ліфт' : '[E] Викликати ліфт  (E+Пробіл вгору, E+← вниз)';
      if (DOOR_XS.some((d) => Math.abs(d - x) < DOOR_HW + 6)) return '[E] Увійти';
      if (!y.base.has && y.floor === Number(loc.slice(1)) && x > 90 && x < CORRIDOR_W - 90 && !y.eliminated) return '[E] Поставити базу';
      if (y.base.has && Math.abs(x - y.base.x) < 70 && y.scrap > 0) return '[F] Укріпити (1 брухт)';
    } else if (loc[0] === 'r') {
      if (x < 48) return '[E] Вийти';
      if (s.furn.some((f) => Math.abs(f.x - x) < 16 && f.ready)) return '[E] Обшукати';
    } else if (s.elev.state === 'open') return '[E] Вийти з ліфта';
    else return 'Натисни 1–9, щоб обрати поверх';
    return '';
  }

  draw(c: CanvasRenderingContext2D, nowMs: number): void {
    const s = this.latest;
    if (!s) return;
    const it = this.interpolated(nowMs);
    const frame: Frame = {
      snap: s, ...it, meId: this.meId, camX: this.cameraX(), time: this.time, fx: this.fx, roster: this.roster,
      hint: this.hint(), banner: this.banner,
    };
    drawFrame(c, frame);
  }
}

