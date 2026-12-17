import {
  AMMO_MAX, ARMOR_PER_PIECE, CAR_W, CONSUMABLE_MAX, CORE_HP, CORE_HW, CORRIDOR_W, DOOR_HW, DOOR_XS, DT, FLOORS,
  FURNITURE_TYPES, FURNITURE_XS, MAX_HP, MIDNIGHT_AT, PET_DMG, PET_HP, PET_RESPAWN, PLATE_H, PLATE_HP, PLATE_W,
  MAX_PLATES_PER_SIDE, PLAYER_H, PLAYER_HW, PREP_TIME, RESPAWN_TIME, ROOMS_PER_FLOOR, ROOM_EXIT_X, ROOM_W,
  SANTA_GIFT_CD, SCRAP_MAX, SET_IDS, SHAFT_W, WEAPONS, parseSetPiece,
} from '../shared/constants.ts';
import type { SetId, WeaponId } from '../shared/constants.ts';
import { stepMove } from '../shared/physics.ts';
import type { Solid } from '../shared/physics.ts';
import type {
  Act, BaseView, FxEvent, ResultEntry, RosterEntry, ServerMsg, Snapshot, YouState,
} from '../shared/protocol.ts';
import { Elevator } from './elevator.ts';
import type { Rng } from './rng.ts';
import { mulberry32 } from './rng.ts';

type LocT = 'c' | 'r' | 'e';
export interface Loc { t: LocT; f: number; r: number }
export const locKey = (l: Loc): string => (l.t === 'c' ? `c${l.f}` : l.t === 'r' ? `r${l.f}-${l.r}` : 'e');
const corridor = (f: number): Loc => ({ t: 'c', f, r: 0 });

interface Held { l: boolean; r: boolean; j: boolean; a: boolean }
interface InputMsg extends Held { seq: number; acts: Act[] }

interface Pet { hp: number; x: number; z: number; f: 1 | -1; cd: number }
interface Base { owner: number; floor: number; x: number; hp: number; L: number[]; R: number[] }
interface Item { id: number; loc: string; k: string; x: number; born: number; noPick: number; noPickBy: number }
interface Furn { x: number; t: string; readyAt: number; busy: boolean }
interface Bullet { id: number; loc: string; x: number; z: number; d: 1 | -1; w: WeaponId; owner: number; dist: number }

export interface Participant { id: number; name: string; color: number; send: (m: ServerMsg) => void }
export interface MatchOptions { seed?: number; prep?: number; onEnd?: (winner: number | null, results: ResultEntry[]) => void }

class P {
  loc: Loc; x = 0; z = 0; vz = 0; kb = 0; lock = 0; face: 1 | -1 = 1;
  hp = MAX_HP; alive = true; eliminated = false; respawnAt = 0; connected = true;
  scrap = 0; ammo = 0; bandage = 0; medkit = 0; mandarin = 0;
  weapons = new Set<WeaponId>(['fist']); cur: WeaponId = 'fist';
  outfit: SetId | null = null; hat: SetId | null = null;
  atkCd = 0; abilityCd = 0; healT = 0; healAmt = 0; searchT = 0; searchMax = 2.5; searchFurn: Furn | null = null;
  stun = 0; alarm = 0;
  pet: Pet | null = null; petRespawnAt = 0;
  queue: InputMsg[] = []; held: Held = { l: false, r: false, j: false, a: false }; lastSeq = 0;
  kills = 0; bases = 0; place = 0; spec = 0;
  constructor(public id: number, public name: string, public color: number, public floor: number, public send: (m: ServerMsg) => void) {
    this.loc = corridor(floor);
  }
  get set(): SetId | null { return this.outfit && this.outfit === this.hat ? this.outfit : null; }
  get armor(): number { return (this.outfit ? 1 : 0) + (this.hat ? 1 : 0); }
  effWeapons(): WeaponId[] {
    const w: WeaponId[] = [...this.weapons];
    if (this.set === 'snowman') w.push('snowball');
    if (this.set === 'ginger') w.push('cane');
    return w;
  }
  curWeapon(): WeaponId { const w = this.effWeapons(); return w.includes(this.cur) ? this.cur : 'fist'; }
}

const r1 = (n: number): number => Math.round(n * 10) / 10;
const bounds = (l: Loc): [number, number] => (l.t === 'c' ? [8, CORRIDOR_W - 8] : l.t === 'r' ? [8, ROOM_W - 8] : [10, CAR_W - 10]);

export class Match {
  readonly players = new Map<number, P>();
  readonly elev = new Elevator();
  readonly bases = new Map<number, Base>();
  items: Item[] = [];
  furn = new Map<string, Furn[]>();
  bullets: Bullet[] = [];
  events: (FxEvent & { loc: string })[] = [];
  tick = 0; time = 0; ended = false;
  private nextId = 1;
  private rng: Rng;
  private prepLeft: number;
  private midnightAnnounced = false;
  private startCount: number;
  private placed = 0;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(parts: Participant[], private opts: MatchOptions = {}) {
    this.rng = mulberry32(opts.seed ?? (Date.now() & 0xffffffff));
    this.prepLeft = opts.prep ?? PREP_TIME;
    const floors = this.shuffle([1, 2, 3, 4, 5, 6, 7, 8]);
    parts.slice(0, 8).forEach((p, i) => {
      const pl = new P(p.id, p.name, p.color, floors[i], p.send);
      pl.x = 300 + this.rng() * 700;
      this.players.set(p.id, pl);
    });
    this.startCount = this.players.size;
    this.elev.onEvent = (e, f) => {
      const k = e === 'open' ? 'elevOpen' : e === 'close' ? 'elevClose' : e === 'arrive' ? 'elevArrive' : 'ding';
      this.fx('*', { k, x: 0, z: 0, n: f });
    };
    this.populate();
    const roster: RosterEntry[] = [...this.players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color, floor: p.floor }));
    for (const p of this.players.values()) p.send({ t: 'start', roster, you: p.id });
  }

  // ---------- setup ----------
  private shuffle<T>(a: T[]): T[] {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  private pick<T>(a: T[]): T { return a[Math.floor(this.rng() * a.length)]; }

  private populate(): void {
    for (let f = 1; f <= FLOORS; f++) {
      const setPiece = `${this.pick(SET_IDS)}_${this.rng() < 0.5 ? 'outfit' : 'hat'}`;
      this.spawnCorridorItem(f, setPiece);
      for (let i = 0; i < 4; i++) this.spawnCorridorItem(f);
      const rooms: Furn[][] = [];
      for (let r = 0; r < ROOMS_PER_FLOOR; r++) {
        const list = FURNITURE_XS.map((x, i) => ({ x, t: FURNITURE_TYPES[(i + r) % 3], readyAt: 0, busy: false }));
        rooms.push(list);
        this.furn.set(`r${f}-${r}`, list);
      }
    }
  }

  private spawnCorridorItem(floor: number, kind?: string): void {
    const x = 80 + this.rng() * (CORRIDOR_W - 160);
    this.addItem(`c${floor}`, kind ?? this.rollLoot(false), x);
  }

  rollLoot(allowSets = true): string {
    const table: [string, number][] = [
      ['scrap', 30], ['ammo', 14], ['bandage', 12], ['mandarin', 10], ['medkit', 4], ['pistol', 5], ['sledge', 4],
    ];
    if (allowSets) table.push(['set', 12]);
    const total = table.reduce((s, e) => s + e[1], 0);
    let v = this.rng() * total;
    for (const [k, w] of table) {
      v -= w;
      if (v <= 0) return k === 'set' ? `${this.pick(SET_IDS)}_${this.rng() < 0.5 ? 'outfit' : 'hat'}` : k;
    }
    return 'scrap';
  }

  addItem(loc: string, k: string, x: number, noPickBy = 0): Item {
    const it: Item = { id: this.nextId++, loc, k, x, born: this.time, noPick: noPickBy ? this.time + 1 : 0, noPickBy };
    this.items.push(it);
    return it;
  }

  private fx(loc: string, e: FxEvent): void { this.events.push({ ...e, loc }); }

  // ---------- public API ----------
  start(intervalMs = 1000 / 30): void {
    this.timer = setInterval(() => this.step(), intervalMs);
  }
  stop(): void { if (this.timer) clearInterval(this.timer); this.timer = null; }

  input(id: number, m: InputMsg): void {
    const p = this.players.get(id);
    if (!p || p.eliminated) return;
    if (p.queue.length < 6) p.queue.push({ seq: m.seq | 0, l: !!m.l, r: !!m.r, j: !!m.j, a: !!m.a, acts: (m.acts ?? []).slice(0, 4) });
  }

  disconnect(id: number): void {
    const p = this.players.get(id);
    if (!p) return;
    p.connected = false;
    if (!p.eliminated) {
      p.alive = false;
      this.dropLoot(p);
      this.eliminate(p);
    }
    this.bases.delete(id);
  }

  // ---------- simulation ----------
  step(): void {
    if (this.ended) return;
    this.tick++;
    this.time += DT;
    if (this.prepLeft > 0) {
      this.prepLeft = Math.max(0, this.prepLeft - DT);
      if (this.prepLeft === 0) this.autoPlaceBases();
    }
    this.elev.update(DT);

    for (const p of this.players.values()) this.stepPlayer(p);
    this.stepBullets();
    this.stepPets();
    this.stepWorld();
    this.checkWin();
    this.broadcast();
    this.events = [];
  }

  private solidsFor(p: P): Solid[] {
    if (p.loc.t !== 'c') return [];
    const out: Solid[] = [];
    for (const b of this.bases.values()) {
      if (b.floor !== p.loc.f || b.owner === p.id) continue;
      for (const w of this.plateRects(b)) out.push({ x0: w.x0, x1: w.x1, h: PLATE_H });
    }
    return out;
  }

  private plateRects(b: Base): { x0: number; x1: number; hp: number; side: 'L' | 'R'; i: number }[] {
    const out: { x0: number; x1: number; hp: number; side: 'L' | 'R'; i: number }[] = [];
    b.L.forEach((hp, i) => { if (hp > 0) { const x1 = b.x - CORE_HW - PLATE_W * i; out.push({ x0: x1 - PLATE_W, x1, hp, side: 'L', i }); } });
    b.R.forEach((hp, i) => { if (hp > 0) { const x0 = b.x + CORE_HW + PLATE_W * i; out.push({ x0, x1: x0 + PLATE_W, hp, side: 'R', i }); } });
    return out;
  }

  private stepPlayer(p: P): void {
    if (p.eliminated) return;
    p.atkCd = Math.max(0, p.atkCd - DT);
    p.abilityCd = Math.max(0, p.abilityCd - DT);
    p.alarm = Math.max(0, p.alarm - DT);
    p.stun = Math.max(0, p.stun - DT);

    if (!p.alive) {
      p.queue.length = 0;
      const b = this.bases.get(p.id);
      if (b && this.time >= p.respawnAt) this.respawn(p, b);
      return;
    }

    // inputs: normally one per tick, catch up when the queue is backed up
    let msg = p.queue.shift();
    if (p.queue.length > 2) msg = p.queue.shift();
    {
      if (msg) { p.held = { l: msg.l, r: msg.r, j: msg.j, a: msg.a }; p.lastSeq = msg.seq; }
      const wasAir = p.z > 0;
      const [mn, mx] = bounds(p.loc);
      if (p.searchT > 0 && (p.held.l || p.held.r || p.held.j)) this.cancelSearch(p);
      if (p.searchT > 0) p.lock = Math.max(p.lock, DT * 2);
      const before = p.vz;
      stepMove(p, p.held, this.solidsFor(p), mn, mx);
      if (p.lock <= 0 || p.searchT <= 0) {
        if (p.held.r && !p.held.l) p.face = 1;
        else if (p.held.l && !p.held.r) p.face = -1;
      }
      if (before === 0 && p.vz > 0) this.fx(locKey(p.loc), { k: 'jump', x: p.x, z: 0, id: p.id });
      if (wasAir && p.z === 0) this.fx(locKey(p.loc), { k: 'land', x: p.x, z: 0, id: p.id });
      if (msg) for (const a of msg.acts) this.act(p, a);
    }
    // timers
    if (p.searchT > 0) {
      p.searchT -= DT;
      if (p.searchT <= 0) this.finishSearch(p);
    }
    if (p.healT > 0) {
      p.healT -= DT;
      if (p.healT <= 0 && p.healAmt > 0) { p.hp = Math.min(MAX_HP, p.hp + p.healAmt); p.healAmt = 0; this.fx(locKey(p.loc), { k: 'heal', x: p.x, z: 0, id: p.id, n: 0 }); }
    }
    // attack
    if (p.held.a && p.atkCd <= 0 && p.healT <= 0 && p.searchT <= 0 && p.lock <= 0.0001 && this.prepLeft <= 0) this.attack(p);
    this.pickups(p);
  }

  private respawn(p: P, b: Base): void {
    p.alive = true; p.hp = MAX_HP; p.loc = corridor(b.floor);
    p.x = b.x + (this.rng() < 0.5 ? -1 : 1) * (CORE_HW + PLATE_W * (MAX_PLATES_PER_SIDE + 1) + 6);
    p.x = Math.min(CORRIDOR_W - 20, Math.max(SHAFT_W + 20, p.x));
    p.z = 0; p.vz = 0; p.kb = 0; p.lock = 0.3;
    p.weapons = new Set(['fist']); p.cur = 'fist';
    this.fx(locKey(p.loc), { k: 'place', x: p.x, z: 0, id: p.id, v: 'respawn' });
  }

  // ---------- actions ----------
  private act(p: P, a: Act): void {
    if (!p.alive || this.ended) return;
    if (a === 'e') this.interact(p);
    else if (a === 'q') this.ability(p);
    else if (a === 'f') this.fortify(p);
    else if (a === 'h') this.heal(p);
    else if (a === 'x') {
      const w = p.effWeapons();
      p.cur = w[(w.indexOf(p.curWeapon()) + 1) % w.length];
    } else if (p.loc.t === 'e' && a >= '1' && a <= '9') {
      if (this.elev.press(Number(a))) this.fx('e', { k: 'btn', x: 0, z: 0, n: Number(a) });
    }
  }

  private interact(p: P): void {
    const l = p.loc;
    if (l.t === 'c') {
      if (p.x < SHAFT_W + 6) {
        if (this.elev.doorsOpen && this.elev.floor === l.f) {
          p.loc = { t: 'e', f: 0, r: 0 }; p.x = 30 + this.rng() * 100; p.z = 0; p.vz = 0; p.kb = 0;
          this.fx(`c${l.f}`, { k: 'door', x: 20, z: 0, id: p.id, v: 'elev' });
        } else {
          this.elev.call(l.f, this.wantDir(p));
        }
        return;
      }
      const di = DOOR_XS.findIndex((dx) => Math.abs(dx - p.x) < DOOR_HW + 6);
      if (di >= 0) {
        this.fx(`c${l.f}`, { k: 'door', x: DOOR_XS[di], z: 0, id: p.id, v: 'open' });
        p.loc = { t: 'r', f: l.f, r: di }; p.x = ROOM_EXIT_X + 10; p.z = 0; p.vz = 0; p.kb = 0;
        return;
      }
      if (!this.bases.has(p.id) && !this.hasLostBase(p) && l.f === p.floor) this.placeBase(p);
    } else if (l.t === 'r') {
      if (p.x < 48) {
        const room = l.r;
        p.loc = corridor(l.f); p.x = DOOR_XS[room]; p.z = 0; p.vz = 0; p.kb = 0;
        this.fx(locKey(p.loc), { k: 'door', x: p.x, z: 0, id: p.id, v: 'close' });
        return;
      }
      const list = this.furn.get(locKey(l)) ?? [];
      const f = list.find((fu) => Math.abs(fu.x - p.x) < 16);
      if (f && !f.busy && this.time >= f.readyAt) {
        f.busy = true; p.searchFurn = f; p.searchT = p.searchMax; p.lock = p.searchMax;
        this.fx(locKey(l), { k: 'search', x: f.x, z: 0, id: p.id });
      }
    } else {
      if (this.elev.doorsOpen) {
        const f = this.elev.floor;
        p.loc = corridor(f); p.x = 24 + this.rng() * 20; p.z = 0; p.vz = 0; p.kb = 0;
        this.fx(locKey(p.loc), { k: 'door', x: 20, z: 0, id: p.id, v: 'exit' });
      }
    }
  }

  private wantDir(p: P): 'up' | 'down' | 'any' {
    // E + jump = call up, E + holding left (into the shaft) = call down, plain E = any direction
    if (p.held.j) return 'up';
    if (p.held.l) return 'down';
    return 'any';
  }

  private hasLostBase(p: P): boolean { return p.place > 0; }

  private placeBase(p: P): void {
    if (p.x < 90 || p.x > CORRIDOR_W - 90) return;
    this.bases.set(p.id, { owner: p.id, floor: p.floor, x: p.x, hp: CORE_HP, L: [], R: [] });
    this.placed++;
    this.fx(locKey(p.loc), { k: 'place', x: p.x, z: 0, id: p.id, v: 'core' });
  }

  private autoPlaceBases(): void {
    for (const p of this.players.values()) {
      if (p.eliminated || this.bases.has(p.id)) continue;
      const b: Base = { owner: p.id, floor: p.floor, x: Math.min(CORRIDOR_W - 100, Math.max(100, p.loc.t === 'c' && p.loc.f === p.floor ? p.x : 600)), hp: CORE_HP, L: [], R: [] };
      this.bases.set(p.id, b);
      this.fx(`c${p.floor}`, { k: 'place', x: b.x, z: 0, id: p.id, v: 'core' });
    }
  }

  private fortify(p: P): void {
    const b = this.bases.get(p.id);
    if (!b || p.loc.t !== 'c' || p.loc.f !== b.floor || Math.abs(p.x - b.x) > 70 || p.scrap < 1) return;
    const side = p.x < b.x ? b.L : b.R;
    const free = side.findIndex((hp) => hp <= 0);
    if (free >= 0) side[free] = PLATE_HP;
    else if (side.length < MAX_PLATES_PER_SIDE) side.push(PLATE_HP);
    else {
      const other = side === b.L ? b.R : b.L;
      const fo = other.findIndex((hp) => hp <= 0);
      if (fo >= 0) other[fo] = PLATE_HP;
      else if (other.length < MAX_PLATES_PER_SIDE) other.push(PLATE_HP);
      else return;
    }
    p.scrap--;
    this.fx(locKey(p.loc), { k: 'plate', x: b.x, z: 0, id: p.id });
  }

  private heal(p: P): void {
    if (p.healT > 0 || p.hp >= MAX_HP) return;
    if (p.medkit > 0 && (p.hp <= 50 || (p.bandage === 0 && p.mandarin === 0))) {
      p.medkit--; p.hp = Math.min(MAX_HP, p.hp + 50); p.healT = 1; p.healAmt = 0;
      this.fx(locKey(p.loc), { k: 'heal', x: p.x, z: 0, id: p.id, n: 50 });
    } else if (p.bandage > 0) {
      p.bandage--; p.healT = 3; p.healAmt = 15;
      this.fx(locKey(p.loc), { k: 'heal', x: p.x, z: 0, id: p.id, n: -1 });
    } else if (p.mandarin > 0) {
      p.mandarin--; p.hp = Math.min(MAX_HP, p.hp + 5); p.healT = 0.4;
      this.fx(locKey(p.loc), { k: 'heal', x: p.x, z: 0, id: p.id, n: 5 });
    }
  }

  private ability(p: P): void {
    const s = p.set;
    if (!s || p.abilityCd > 0) return;
    const lk = locKey(p.loc);
    if (s === 'santa') {
      p.abilityCd = SANTA_GIFT_CD;
      this.addItem(lk, 'gift', Math.min(bounds(p.loc)[1], Math.max(bounds(p.loc)[0], p.x + p.face * 16)));
      this.fx(lk, { k: 'ability', x: p.x, z: 0, id: p.id, v: 'santa' });
    } else if (s === 'reindeer') {
      if (p.pet || this.time < p.petRespawnAt) return;
      p.pet = { hp: PET_HP, x: p.x + p.face * 14, z: 0, f: p.face, cd: 0 };
      this.fx(lk, { k: 'summon', x: p.x, z: 0, id: p.id });
    }
  }

  // ---------- combat ----------
  private startedFight(): boolean { return this.prepLeft <= 0; }

  private attack(p: P): void {
    const wid = p.curWeapon();
    const w = WEAPONS[wid];
    const lk = locKey(p.loc);
    if (w.ammo && p.ammo <= 0) { p.atkCd = 0.35; this.fx(lk, { k: 'empty', x: p.x, z: 0, id: p.id }); return; }
    p.atkCd = w.cd;
    if (w.ammo) p.ammo--;
    if (!w.melee) {
      this.bullets.push({ id: this.nextId++, loc: lk, x: p.x + p.face * 8, z: 11 + p.z, d: p.face, w: wid, owner: p.id, dist: 0 });
      this.fx(lk, { k: 'shot', x: p.x + p.face * 8, z: 11 + p.z, id: p.id, w: wid, f: p.face });
      p.kb -= p.face * 12;
      return;
    }
    this.fx(lk, { k: 'swing', x: p.x, z: p.z, id: p.id, w: wid, f: p.face });
    const a = p.x, b = p.x + p.face * (PLAYER_HW + w.reach);
    const lo = Math.min(a, b), hi = Math.max(a, b);
    let hitSomething = false;
    for (const t of this.players.values()) {
      if (t === p || !t.alive || locKey(t.loc) !== lk) continue;
      if (t.x + PLAYER_HW < lo || t.x - PLAYER_HW > hi || Math.abs(t.z - p.z) > 18) continue;
      this.damagePlayer(t, w.dmg, p, p.face * w.kb, wid);
      hitSomething = true;
    }
    for (const o of this.players.values()) {
      const pet = o.pet;
      if (!pet || o === p || locKey(o.loc) !== lk) continue;
      if (pet.x + 6 < lo || pet.x - 6 > hi || Math.abs(pet.z - p.z) > 16) continue;
      this.damagePet(o, w.dmg, p.face * w.kb * 0.5);
      hitSomething = true;
    }
    if (p.loc.t === 'c') this.meleeBase(p, w, lo, hi, p.face);
    void hitSomething;
  }

  private meleeBase(p: P, w: (typeof WEAPONS)[WeaponId], lo: number, hi: number, dir: 1 | -1): void {
    const lk = locKey(p.loc);
    let best: { b: Base; plate: ReturnType<Match['plateRects']>[number] } | null = null;
    let bestD = Infinity;
    for (const b of this.bases.values()) {
      if (b.floor !== p.loc.f || b.owner === p.id) continue;
      for (const pl of this.plateRects(b)) {
        if (pl.x1 < lo || pl.x0 > hi) continue;
        const d = dir === 1 ? pl.x0 - p.x : p.x - pl.x1;
        if (d < bestD) { bestD = d; best = { b, plate: pl }; }
      }
    }
    if (best) {
      const { b, plate } = best;
      const arr = plate.side === 'L' ? b.L : b.R;
      this.fx(lk, { k: 'metal', x: dir === 1 ? plate.x0 : plate.x1, z: 14, id: p.id, n: w.plate });
      if (w.plate > 0) {
        arr[plate.i] -= w.plate;
        this.alertOwner(b);
        if (arr[plate.i] <= 0) { arr[plate.i] = 0; this.fx(lk, { k: 'plateBreak', x: (plate.x0 + plate.x1) / 2, z: 14 }); }
      }
      return;
    }
    for (const b of this.bases.values()) {
      if (b.floor !== p.loc.f || b.owner === p.id || b.x + CORE_HW < lo || b.x - CORE_HW > hi) continue;
      this.damageCore(b, w.core, p);
    }
  }

  private alertOwner(b: Base): void {
    const o = this.players.get(b.owner);
    if (o) o.alarm = 4;
  }

  private damageCore(b: Base, dmg: number, by: P): void {
    if (dmg <= 0) return;
    b.hp -= dmg;
    this.alertOwner(b);
    this.fx(`c${b.floor}`, { k: 'core', x: b.x, z: 12, n: dmg, id: by.id });
    if (b.hp <= 0) {
      this.bases.delete(b.owner);
      by.bases++;
      const o = this.players.get(b.owner);
      if (o) o.place = 1; // base lost: no more respawns
      this.fx('*', { k: 'coreDestroyed', x: b.x, z: 0, id: b.owner, n: b.floor });
      if (o && !o.alive) this.eliminate(o);
    }
  }

  damagePlayer(t: P, dmg: number, by: P | null, kb: number, w?: WeaponId): void {
    if (!t.alive || this.ended || !this.startedFight()) return;
    const real = Math.max(1, Math.round(dmg * (1 - t.armor * ARMOR_PER_PIECE)));
    t.hp -= real;
    t.kb += kb;
    t.stun = 0.2;
    if (t.searchT > 0) this.cancelSearch(t);
    this.fx(locKey(t.loc), { k: 'hit', x: t.x, z: t.z + 12, n: real, id: t.id, w, f: kb >= 0 ? 1 : -1 });
    if (t.hp <= 0) this.kill(t, by);
  }

  private damagePet(owner: P, dmg: number, kb: number): void {
    const pet = owner.pet;
    if (!pet) return;
    pet.hp -= dmg;
    pet.x += Math.sign(kb) * 6;
    this.fx(locKey(owner.loc), { k: 'hit', x: pet.x, z: pet.z + 6, n: Math.round(dmg), id: -owner.id });
    if (pet.hp <= 0) {
      owner.pet = null; owner.petRespawnAt = this.time + PET_RESPAWN;
      this.fx(locKey(owner.loc), { k: 'death', x: pet.x, z: 0, id: -owner.id });
    }
  }

  private kill(t: P, by: P | null): void {
    t.alive = false; t.hp = 0;
    if (by && by !== t) by.kills++;
    this.fx(locKey(t.loc), { k: 'death', x: t.x, z: t.z, id: t.id, v: t.outfit ?? '' });
    this.cancelSearch(t);
    this.dropLoot(t);
    t.pet = null;
    t.respawnAt = this.time + RESPAWN_TIME;
    t.spec = by && by.alive ? by.id : 0;
    if (!this.bases.has(t.id)) this.eliminate(t);
  }

  private dropLoot(t: P): void {
    const lk = locKey(t.loc);
    const drop = (k: string, n = 1): void => { for (let i = 0; i < n; i++) this.addItem(lk, k, t.x + (this.rng() - 0.5) * 24, t.id); };
    drop('scrap', t.scrap); drop('ammo', Math.ceil(t.ammo / 6)); drop('bandage', t.bandage); drop('medkit', t.medkit); drop('mandarin', t.mandarin);
    if (t.weapons.has('pistol')) drop('pistol');
    if (t.weapons.has('sledge')) drop('sledge');
    if (t.outfit) drop(`${t.outfit}_outfit`);
    if (t.hat) drop(`${t.hat}_hat`);
    t.scrap = 0; t.ammo = 0; t.bandage = 0; t.medkit = 0; t.mandarin = 0;
    t.outfit = null; t.hat = null;
    t.weapons = new Set(['fist']); t.cur = 'fist';
  }

  private eliminate(t: P): void {
    if (t.eliminated) return;
    t.eliminated = true; t.alive = false;
    t.place = 0;
    this.outOrder.push(t.id);
  }
  private outOrder: number[] = [];

  private cancelSearch(p: P): void {
    if (p.searchT > 0 || p.searchFurn) {
      if (p.searchFurn) p.searchFurn.busy = false;
      p.searchFurn = null; p.searchT = 0; p.lock = 0;
    }
  }

  private finishSearch(p: P): void {
    const f = p.searchFurn;
    p.searchFurn = null; p.searchT = 0; p.lock = 0;
    if (!f) return;
    f.busy = false;
    f.readyAt = this.time + 120;
    const lk = locKey(p.loc);
    const n = 1 + (this.rng() < 0.4 ? 1 : 0);
    for (let i = 0; i < n; i++) this.addItem(lk, this.rollLoot(true), f.x + (this.rng() - 0.5) * 30);
    this.fx(lk, { k: 'searchDone', x: f.x, z: 0, id: p.id });
  }

  // ---------- bullets / pets / world ----------
  private stepBullets(): void {
    const keep: Bullet[] = [];
    for (const b of this.bullets) {
      const w = WEAPONS[b.w];
      const sp = (w.speed ?? 300) * DT;
      const x0 = b.x, x1 = b.x + b.d * sp;
      const lo = Math.min(x0, x1), hi = Math.max(x0, x1);
      let hitAt = Infinity; let kind: 'p' | 'pet' | 'plate' | 'core' | 'wall' | null = null;
      let tp: P | null = null; let tb: Base | null = null; let plateRef: ReturnType<Match['plateRects']>[number] | null = null;
      const consider = (px: number, k: typeof kind, set: () => void): void => {
        const d = Math.abs(px - x0);
        if (d < hitAt) { hitAt = d; kind = k; set(); }
      };
      const loc = b.loc;
      const isCorr = loc[0] === 'c';
      const [mn, mx] = loc[0] === 'c' ? [8, CORRIDOR_W - 8] : loc[0] === 'r' ? [8, ROOM_W - 8] : [10, CAR_W - 10];
      if (x1 < mn) consider(mn, 'wall', () => {}); else if (x1 > mx) consider(mx, 'wall', () => {});
      for (const t of this.players.values()) {
        if (t.id === b.owner || !t.alive || locKey(t.loc) !== loc) continue;
        if (t.x + PLAYER_HW < lo || t.x - PLAYER_HW > hi || b.z < t.z || b.z > t.z + PLAYER_H) continue;
        consider(t.x, 'p', () => { tp = t; });
      }
      for (const o of this.players.values()) {
        const pet = o.pet;
        if (!pet || o.id === b.owner || locKey(o.loc) !== loc) continue;
        if (pet.x + 6 < lo || pet.x - 6 > hi || b.z > pet.z + 14) continue;
        consider(pet.x, 'pet', () => { tp = o; });
      }
      if (isCorr) {
        const floor = Number(loc.slice(1));
        for (const base of this.bases.values()) {
          if (base.floor !== floor || base.owner === b.owner) continue;
          for (const pl of this.plateRects(base)) {
            if (pl.x1 < lo || pl.x0 > hi || b.z > PLATE_H) continue;
            const edge = b.d === 1 ? pl.x0 : pl.x1;
            consider(edge, 'plate', () => { tb = base; plateRef = pl; });
          }
          if (base.x + CORE_HW >= lo && base.x - CORE_HW <= hi && b.z < 26) consider(b.d === 1 ? base.x - CORE_HW : base.x + CORE_HW, 'core', () => { tb = base; });
        }
      }
      b.dist += sp;
      if (kind) {
        const hx = x0 + b.d * hitAt;
        const att = this.players.get(b.owner);
        if (kind === 'p' && tp && att) { if (this.startedFight()) this.damagePlayer(tp, w.dmg, att, b.d * w.kb, b.w); }
        else if (kind === 'pet' && tp && this.startedFight()) this.damagePet(tp, w.dmg, b.d * w.kb);
        else if (kind === 'plate' && tb && plateRef) {
          const base = tb as Base; const pl = plateRef as ReturnType<Match['plateRects']>[number];
          this.fx(loc, { k: 'metal', x: hx, z: b.z, id: b.owner, f: (-b.d) as 1 | -1 });
          if (this.startedFight() && w.plate > 0) {
            const arr = pl.side === 'L' ? base.L : base.R;
            arr[pl.i] -= w.plate; this.alertOwner(base);
            if (arr[pl.i] <= 0) { arr[pl.i] = 0; this.fx(loc, { k: 'plateBreak', x: (pl.x0 + pl.x1) / 2, z: 14 }); }
          }
        } else if (kind === 'core' && tb) {
          if (this.startedFight() && att) this.damageCore(tb, w.core, att);
          else this.fx(loc, { k: 'metal', x: hx, z: b.z, id: b.owner, f: (-b.d) as 1 | -1 });
        } else if (kind === 'wall') this.fx(loc, { k: 'metal', x: hx, z: b.z, id: b.owner, f: (-b.d) as 1 | -1, v: 'wall' });
        continue;
      }
      b.x = x1;
      if (b.dist < (w.range ?? 300)) keep.push(b);
    }
    this.bullets = keep;
  }

  private stepPets(): void {
    for (const p of this.players.values()) {
      const pet = p.pet;
      if (!pet) continue;
      if (!p.alive || p.set !== 'reindeer') { p.pet = null; continue; }
      pet.cd = Math.max(0, pet.cd - DT);
      const lk = locKey(p.loc);
      // follow owner across locations
      if (pet.z === 0 && Math.abs(pet.x - p.x) > 400) pet.x = p.x;
      let target: P | null = null; let bd = 140;
      for (const t of this.players.values()) {
        if (t === p || !t.alive || locKey(t.loc) !== lk) continue;
        const d = Math.abs(t.x - pet.x);
        if (d < bd) { bd = d; target = t; }
      }
      const [mn, mx] = bounds(p.loc);
      if (target && this.startedFight()) {
        const dx = target.x - pet.x;
        pet.f = dx >= 0 ? 1 : -1;
        if (Math.abs(dx) > 10) pet.x += pet.f * 70 * DT;
        else if (pet.cd <= 0) {
          pet.cd = 0.7;
          this.fx(lk, { k: 'bite', x: pet.x, z: 4, id: -p.id });
          this.damagePlayer(target, PET_DMG, p, pet.f * 60);
        }
      } else {
        const dx = p.x - pet.x;
        if (Math.abs(dx) > 26) { pet.f = dx >= 0 ? 1 : -1; pet.x += pet.f * 75 * DT; }
      }
      pet.x = Math.min(mx, Math.max(mn, pet.x));
    }
  }

  private stepWorld(): void {
    // gifts and corridor loot respawn, dropped items despawn
    if (this.tick % 30 === 0) {
      this.items = this.items.filter((i) => !(i.k === 'gift' && this.time - i.born > 60) && !(this.time - i.born > 300 && i.noPickBy));
      if (this.tick % 900 === 0) {
        for (let f = 1; f <= FLOORS; f++) {
          const n = this.items.filter((i) => i.loc === `c${f}`).length;
          if (n < 4) this.spawnCorridorItem(f);
        }
      }
      if (this.time > MIDNIGHT_AT) {
        if (!this.midnightAnnounced) { this.midnightAnnounced = true; this.fx('*', { k: 'ability', x: 0, z: 0, v: 'midnight' }); }
        for (const b of this.bases.values()) {
          for (const arr of [b.L, b.R]) for (let i = 0; i < arr.length; i++) if (arr[i] > 0) { arr[i] -= 2; if (arr[i] <= 0) arr[i] = 0; }
        }
      }
    }
  }

  private pickups(p: P): void {
    const lk = locKey(p.loc);
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (it.loc !== lk || Math.abs(it.x - p.x) > 10 || p.z > 14) continue;
      if (it.noPick > this.time && it.noPickBy === p.id) continue;
      if (this.take(p, it)) { this.items.splice(i, 1); i--; }
    }
  }

  private take(p: P, it: Item): boolean {
    const lk = locKey(p.loc);
    const ok = (): boolean => { this.fx(lk, { k: 'pickup', x: it.x, z: 0, id: p.id, v: it.k }); return true; };
    switch (it.k) {
      case 'scrap': if (p.scrap >= SCRAP_MAX) return false; p.scrap++; return ok();
      case 'ammo': if (p.ammo >= AMMO_MAX) return false; p.ammo = Math.min(AMMO_MAX, p.ammo + 6); return ok();
      case 'bandage': if (p.bandage >= CONSUMABLE_MAX) return false; p.bandage++; return ok();
      case 'medkit': if (p.medkit >= CONSUMABLE_MAX) return false; p.medkit++; return ok();
      case 'mandarin': if (p.mandarin >= CONSUMABLE_MAX) return false; p.mandarin++; return ok();
      case 'pistol': if (p.weapons.has('pistol')) { if (p.ammo >= AMMO_MAX) return false; p.ammo = Math.min(AMMO_MAX, p.ammo + 6); } else { p.weapons.add('pistol'); p.ammo = Math.min(AMMO_MAX, p.ammo + 8); } return ok();
      case 'sledge': if (p.weapons.has('sledge')) return false; p.weapons.add('sledge'); return ok();
      case 'gift': {
        const n = 2 + (this.rng() < 0.5 ? 1 : 0);
        for (let i = 0; i < n; i++) this.addItem(lk, this.rollLoot(true), it.x + (i - 1) * 12 + (this.rng() - 0.5) * 6, p.id);
        this.fx(lk, { k: 'gift', x: it.x, z: 0, id: p.id });
        return true;
      }
    }
    const sp = parseSetPiece(it.k);
    if (sp) {
      const cur = sp.slot === 'outfit' ? p.outfit : p.hat;
      if (cur === sp.set) return false;
      if (cur) this.addItem(lk, `${cur}_${sp.slot}`, p.x, p.id);
      if (sp.slot === 'outfit') p.outfit = sp.set; else p.hat = sp.set;
      if (p.pet && p.set !== 'reindeer') p.pet = null;
      return ok();
    }
    return false;
  }

  // ---------- win ----------
  private checkWin(): void {
    if (this.ended || this.startCount < 2) return;
    const alive = [...this.players.values()].filter((p) => !p.eliminated);
    if (alive.length > 1) return;
    this.finish(alive[0]?.id ?? null);
  }

  private finish(winner: number | null): void {
    this.ended = true;
    this.stop();
    const total = this.players.size;
    const results: ResultEntry[] = [...this.players.values()].map((p) => {
      let place = 1;
      if (p.id !== winner) { const idx = this.outOrder.indexOf(p.id); place = total - (idx < 0 ? 0 : idx); }
      return { id: p.id, name: p.name, color: p.color, place, kills: p.kills, bases: p.bases };
    }).sort((a, b) => a.place - b.place);
    const msg: ServerMsg = { t: 'end', winner, results };
    for (const p of this.players.values()) if (p.connected) p.send(msg);
    this.opts.onEnd?.(winner, results);
  }

  // ---------- network ----------
  private broadcast(): void {
    for (const p of this.players.values()) {
      if (!p.connected) continue;
      p.send(this.snapshotFor(p));
    }
  }

  snapshotFor(p: P): Snapshot {
    let view: P = p;
    if (!p.alive) {
      const t = this.players.get(p.spec);
      if (!p.eliminated && p.spec === 0) view = p;
      else if (t && t.alive) view = t;
      else if (p.eliminated || !this.bases.has(p.id)) {
        const any = [...this.players.values()].find((o) => o.alive);
        if (any) view = any;
      }
    }
    const vl = locKey(view.loc);
    const players = [...this.players.values()].filter((o) => o.alive && locKey(o.loc) === vl).map((o) => ({
      id: o.id, x: r1(o.x), z: r1(o.z), f: o.face, hp: o.hp, o: o.outfit, h: o.hat, w: o.curWeapon(),
      stun: o.stun > 0, heal: o.healT > 0, search: o.searchT > 0,
    }));
    const pets = [...this.players.values()].filter((o) => o.pet && locKey(o.loc) === vl).map((o) => ({
      id: o.id, x: r1(o.pet!.x), z: r1(o.pet!.z), f: o.pet!.f, hp: o.pet!.hp,
    }));
    const items = this.items.filter((i) => i.loc === vl).map((i) => ({ id: i.id, k: i.k, x: r1(i.x) }));
    const bullets = this.bullets.filter((b) => b.loc === vl).map((b) => ({ id: b.id, x: r1(b.x), z: r1(b.z), d: b.d, k: b.w }));
    const bases: BaseView[] = [];
    if (vl[0] === 'c') {
      const floor = Number(vl.slice(1));
      for (const b of this.bases.values()) if (b.floor === floor) bases.push({ o: b.owner, x: b.x, hp: b.hp, L: b.L, R: b.R });
    }
    const furn = (this.furn.get(vl) ?? []).map((f) => ({ x: f.x, t: f.t, ready: this.time >= f.readyAt && !f.busy }));
    const myBase = this.bases.get(p.id);
    const set = p.set;
    const you: YouState = {
      alive: p.alive, eliminated: p.eliminated, respawn: Math.max(0, r1(p.respawnAt - this.time)), hp: Math.max(0, p.hp), mhp: MAX_HP,
      loc: locKey(p.loc), x: r1(p.x), z: r1(p.z), vz: r1(p.vz), kb: r1(p.kb), lock: Math.round(p.lock * 1000) / 1000, f: p.face,
      scrap: p.scrap, ammo: p.ammo, bandage: p.bandage, medkit: p.medkit, mandarin: p.mandarin,
      weapons: p.effWeapons(), cur: p.curWeapon(), o: p.outfit, h: p.hat, set,
      ability: set === 'santa' ? r1(p.abilityCd) : set === 'reindeer' ? (p.pet ? 0 : r1(Math.max(0, p.petRespawnAt - this.time))) : -1,
      abilityMax: set === 'santa' ? SANTA_GIFT_CD : set === 'reindeer' ? PET_RESPAWN : 0,
      base: { has: !!myBase, hp: myBase ? Math.max(0, myBase.hp) : 0, plates: myBase ? [...myBase.L, ...myBase.R].filter((h) => h > 0).length : 0, floor: p.floor, x: myBase?.x ?? 0 },
      alarm: r1(p.alarm), search: r1(p.searchT), searchMax: p.searchMax, heals: r1(p.healT), kills: p.kills, floor: p.floor,
    };
    const fx = this.events.filter((e) => e.loc === vl || e.loc === '*').map(({ loc, ...e }) => { void loc; return e; });
    const status: [number, number][] = [...this.players.values()].map((o) => [o.id, o.eliminated ? 0 : o.alive ? (this.bases.has(o.id) ? 1 : 2) : 3]);
    return {
      t: 's', tick: this.tick, ack: p.lastSeq, you, view: { loc: vl, x: r1(view.x), spec: view === p ? null : view.id },
      players, pets, items, bullets, bases, furn, elev: this.elev.view(), status,
      prep: Math.ceil(this.prepLeft), clock: Math.floor(this.time), fx,
    };
  }
}

