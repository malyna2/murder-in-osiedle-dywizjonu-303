import {
  AIRDROP_EVERY, AMMO_MAX, ARMOR_PER_PIECE_HP, CAR_W, CORE_HP, CORE_HW, CORRIDOR_W, DOOR_HW, DOOR_XS, DT, FORTIFY_HP, FURN_DEF,
  FURN_SLOTS, GRAVITY, ITEM_MAX, ITEM_REACH, MANDARIN_STAM, MAX_FORT, MAX_HP, MEDKIT_MAX, MIDNIGHT_AT, PET_DMG, PET_HP,
  PET_RESPAWN, PLAYER_H, PLAYER_HW, PREP_TIME, RESPAWN_TIME, ROOMS_PER_FLOOR, ROOM_DOOR_HW, ROOM_DOOR_X, ROOM_W, SANTA_GIFT_CD,
  SET_IDS, SHAFT_W, SLOT_KEYS, STAM_MAX, WEAPONS, floorsFor, parseSetPiece,
} from '../shared/constants.ts';
import type { SetId, WeaponId } from '../shared/constants.ts';
import {
  BLEED_DPS, BLIND_VIS, CHIMES_DMG_MULT, CHIMES_GIFT_EVERY, COMMON_LOOT, DARK_VIS, EVENT_DEFS, EXTRA_WEAPONS, FLOOD_SPEED, INV_KINDS, INV_MAX,
  KEY_MAX, LOCKED_BONUS_ITEMS, LOCKED_CHANCE, MOUSE_DMG, PAIN_DMG_MULT, PAN_PARRY, PETARD_CORE, PETARD_DMG, RARE_LOOT, STASH_LOOT, STATUS_SPEED,
  THEMES, THEME_FURN, THEME_LOOT, THROW_INFO, THROW_ORDER, TRAP_INFO, TRAP_ORDER, TRAP_REVEAL, USE_ORDER, WEAPON_CYCLE,
} from '../shared/content.ts';
import type { EventKind, StatusId, Theme, TrapKind } from '../shared/content.ts';
import { EventScheduler } from './events.ts';
import type { EventOptions } from './events.ts';
import { stepMove } from '../shared/physics.ts';
import type {
  Act, BaseView, FxEvent, NadeView, RoomView, TrapView, ResultEntry, RosterEntry, ServerMsg, Snapshot, Target, YouState,
} from '../shared/protocol.ts';
import { Elevator } from './elevator.ts';
import { botThink, newMind } from './bots.ts';
import type { BotMind } from './bots.ts';
import type { Rng } from './rng.ts';
import { mulberry32 } from './rng.ts';

type LocT = 'c' | 'r' | 'e';
export interface Loc { t: LocT; f: number; r: number }
export const locKey = (l: Loc): string => (l.t === 'c' ? `c${l.f}` : l.t === 'r' ? `r${l.f}-${l.r}` : 'e');
const corridor = (f: number): Loc => ({ t: 'c', f, r: 0 });

interface Held { l: boolean; r: boolean; s: boolean; a: boolean; j: boolean }
interface InputMsg extends Held { seq: number; acts: Act[] }

interface Pet { hp: number; x: number; z: number; f: 1 | -1; cd: number }
/** A base is a single core in the owner's corridor or one of their rooms. Fortifying only raises its HP. */
interface Base { key: number; owner: number; floor: number; loc: Loc; lk: string; x: number; hp: number; mhp: number; lvl: number }
interface Item { id: number; loc: string; k: string; x: number; z: number; vx: number; vz: number; born: number; noPick: number; noPickBy: number }
interface Furn { x: number; t: string; readyAt: number; busy: boolean }
interface Trap { id: number; loc: string; x: number; k: TrapKind; owner: number; armAt: number; dieAt: number }
interface Nade { id: number; loc: string; x: number; d: 1 | -1; k: 'flashbang' | 'petard' | 'champagne'; owner: number; t: number; v: number }
interface Room { theme: Theme; locked: boolean; vault: boolean }
interface Bullet { id: number; loc: string; x: number; z: number; d: 1 | -1; w: WeaponId; owner: number; dist: number }

export interface Participant { id: number; name: string; color: number; send: (m: ServerMsg) => void; bot?: boolean }
export interface MatchOptions { events?: EventOptions; seed?: number; prep?: number; teams?: boolean; onEnd?: (winner: number | null, results: ResultEntry[]) => void }

export class P {
  bot: BotMind | null = null;
  loc: Loc; x = 0; z = 0; vz = 0; kb = 0; lock = 0; face: 1 | -1 = 1;
  stam = STAM_MAX; exh = false; rd = 0; team = -1;
  hp = MAX_HP; alive = true; eliminated = false; respawnAt = 0; connected = true;
  scrap = 0; ammo = 0; bandage = 0; medkit = 0; mandarin = 0;
  inv: Record<string, number> = {}; st = new Map<StatusId, number>(); parryT = 0; lastHit = 0; bleedAcc = 0; spd = 1;
  weapons = new Set<WeaponId>(['fist']); cur: WeaponId = 'fist';
  outfit: SetId | null = null; hat: SetId | null = null;
  atkCd = 0; abilityCd = 0; healT = 0; healAmt = 0; searchT = 0; searchMax = 2.5; searchFurn: Furn | null = null;
  stun = 0; alarm = 0;
  pet: Pet | null = null; petRespawnAt = 0;
  queue: InputMsg[] = []; held: Held = { l: false, r: false, s: false, a: false, j: false }; lastSeq = 0;
  kills = 0; bases = 0; place = 0; spec = 0;
  constructor(public id: number, public name: string, public color: number, public floor: number, public send: (m: ServerMsg) => void) {
    this.loc = corridor(floor);
  }
  get set(): SetId | null { return this.outfit && this.outfit === this.hat ? this.outfit : null; }
  armorHp = 0;
  get armorMax(): number { return this.armor * ARMOR_PER_PIECE_HP; }
  get armor(): number { return (this.outfit ? 1 : 0) + (this.hat ? 1 : 0); }
  effWeapons(): WeaponId[] {
    const w: WeaponId[] = [...this.weapons];
    if (this.set === 'snowman') w.push('snowball');
    if (this.set === 'ginger') w.push('cane');
    return w;
  }
  has(k: string): number { return this.inv[k] ?? 0; }
  /** Next weapon in the R cycle. */
  cycle(): WeaponId {
    const have = this.effWeapons();
    const order = WEAPON_CYCLE.filter((w) => have.includes(w));
    const i = order.indexOf(this.curWeapon());
    return order[(i + 1) % order.length];
  }
  /** Weapon on slot Z / X / C / V, or null when the slot is empty. */
  slot(k: (typeof SLOT_KEYS)[number]): WeaponId | null {
    const w = k === 'z' ? 'fist' : k === 'x' ? 'sledge' : k === 'c' ? 'pistol' : this.set === 'snowman' ? 'snowball' : this.set === 'ginger' ? 'cane' : null;
    return w && this.effWeapons().includes(w) ? w : null;
  }
  curWeapon(): WeaponId { const w = this.effWeapons(); return w.includes(this.cur) ? this.cur : 'fist'; }
}

const r1 = (n: number): number => Math.round(n * 10) / 10;
const bounds = (l: Loc): [number, number] => (l.t === 'c' ? [12, CORRIDOR_W - 12] : l.t === 'r' ? [12, ROOM_W - 12] : [10, CAR_W - 10]);
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

export class Match {
  readonly players = new Map<number, P>();
  readonly elev: Elevator;
  readonly nFloors: number;
  readonly roof: number;
  readonly bases = new Map<number, Base>();
  items: Item[] = [];
  furn = new Map<string, Furn[]>();
  bullets: Bullet[] = [];
  traps: Trap[] = [];
  nades: Nade[] = [];
  rooms = new Map<string, Room>();
  readonly sched: EventScheduler;
  private chimeGift = 0;
  events: (FxEvent & { loc: string })[] = [];
  tick = 0; time = 0; ended = false;
  private nextId = 1;
  private rng: Rng;
  private prepLeft: number;
  private midnightAnnounced = false;
  private startCount: number;
  private nextAirdrop = 0;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(parts: Participant[], private opts: MatchOptions = {}) {
    this.rng = mulberry32(opts.seed ?? (Date.now() & 0xffffffff));
    this.prepLeft = opts.prep ?? PREP_TIME;
    const n = Math.min(8, parts.length);
    this.nFloors = floorsFor(n); this.roof = this.nFloors; // top floor belongs to nobody
    this.elev = new Elevator(this.nFloors);
    const floors = this.shuffle(Array.from({ length: this.nFloors - 1 }, (_, i) => i + 1));
    parts.slice(0, 8).forEach((p, i) => {
      const pl = new P(p.id, p.name, p.color, floors[i], p.send);
      pl.x = 150 + this.rng() * (CORRIDOR_W - 300);
      if (p.bot) { pl.bot = newMind(); pl.bot.target = pl.floor; }
      this.players.set(p.id, pl);
    });
    if (opts.teams) [...this.shuffle([...this.players.values()])].forEach((pl, i) => { pl.team = i % 2; });
    this.sched = new EventScheduler(this.rng, opts.events);
    this.startCount = this.players.size;
    this.nextAirdrop = (opts.prep ?? PREP_TIME) + 20;
    this.elev.onEvent = (e, f) => {
      const k = e === 'open' ? 'elevOpen' : e === 'close' ? 'elevClose' : e === 'arrive' ? 'elevArrive' : 'ding';
      this.fx('*', { k, x: 0, z: 0, n: f });
    };
    this.populate();
    const roster: RosterEntry[] = [...this.players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color, floor: p.floor, team: p.team }));
    for (const p of this.players.values()) if (!p.bot) p.send({ t: 'start', roster, you: p.id });
  }

  // ---------- setup ----------
  private shuffle<T>(a: T[]): T[] {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  private pick<T>(a: T[]): T { return a[Math.floor(this.rng() * a.length)]; }

  private populate(): void {
    for (let f = 1; f <= this.nFloors; f++) {
      if (f === this.roof) {
        for (let i = 0; i < 5; i++) this.spawnCorridorItem(f, this.rollLoot(true));
        continue;
      }
      const setPiece = `${this.pick(SET_IDS)}_${this.rng() < 0.5 ? 'outfit' : 'hat'}`;
      this.spawnCorridorItem(f, setPiece);
      for (let i = 0; i < 4; i++) this.spawnCorridorItem(f);
      // themed apartments: every floor gets a few, a fuse room somewhere in the building, and maybe one locked door
      const themes = this.shuffle(Array.from({ length: ROOMS_PER_FLOOR }, (_, i) => (i < 2 ? 'plain' : this.pick(THEMES.filter((t) => t !== 'fuse'))) as Theme));
      if (f % 2 === 1 || f === 2) themes[themes.indexOf('plain') >= 0 ? themes.indexOf('plain') : 0] = 'fuse';
      const lockedAt = this.rng() < LOCKED_CHANCE ? this.pick(themes.map((t, i) => (t === 'fuse' ? -1 : i)).filter((i) => i >= 0)) : -1;
      for (let r = 0; r < ROOMS_PER_FLOOR; r++) {
        const th = themes[r];
        this.rooms.set(`r${f}-${r}`, { theme: th, locked: r === lockedAt, vault: r === lockedAt });
        this.furn.set(`r${f}-${r}`, FURN_SLOTS.map((s) => ({ x: s.x, t: THEME_FURN[th]?.[s.t] ?? s.t, readyAt: 0, busy: false })));
      }
    }
  }

  private spawnCorridorItem(floor: number, kind?: string): void {
    const x = 80 + this.rng() * (CORRIDOR_W - 160);
    this.addItem(`c${floor}`, kind ?? this.rollLoot(false), x);
  }

  private weighted(table: [string, number][]): string {
    const total = table.reduce((t, e) => t + e[1], 0);
    let v = this.rng() * total;
    for (const [k, w] of table) { v -= w; if (v <= 0) return k; }
    return table[0][0];
  }

  /** Loot of a room or the corridor. `theme` mixes the themed table into the common one, `rare` guarantees rarity 1+. */
  rollLoot(allowSets = true, theme: Theme = 'plain', rare = false): string {
    if (rare) return this.weighted(RARE_LOOT);
    const themed = THEME_LOOT[theme];
    if (themed.length && this.rng() < 0.65) return this.weighted(themed);
    const table: [string, number][] = [...COMMON_LOOT];
    if (allowSets) table.push(['set', 10]);
    const k = this.weighted(table);
    return k === 'set' ? `${this.pick(SET_IDS)}_${this.rng() < 0.5 ? 'outfit' : 'hat'}` : k;
  }

  /**
   * Put an item on the ground. With `toss` it pops out of its source with a small hop and lands at a random distance
   * (or at `vx` if given), so loot never stacks in one spot.
   */
  addItem(loc: string, k: string, x: number, noPickBy = 0, toss: boolean | number = false): Item {
    const vx = typeof toss === 'number' ? toss : toss ? (this.rng() < 0.5 ? -1 : 1) * (25 + this.rng() * 45) : 0;
    const it: Item = {
      id: this.nextId++, loc, k, x, z: toss !== false ? 6 : 0, vx, vz: toss !== false ? 130 + this.rng() * 70 : 0,
      born: this.time, noPick: noPickBy ? this.time + 1 : 0, noPickBy,
    };
    this.items.push(it);
    return it;
  }

  private fx(loc: string, e: FxEvent): void { this.events.push({ ...e, loc }); }

  /** One base per player, or one shared by both teammates in 2v2. */
  private bkey(p: P): number { return p.team >= 0 ? 1000 + p.team : p.id; }
  baseOf(p: P): Base | undefined { return this.bases.get(this.bkey(p)); }
  members(key: number): P[] { return [...this.players.values()].filter((q) => this.bkey(q) === key); }

  /** In 2v2 teammates never hurt each other or each other's bases. */
  private allied(a: P | undefined | null, b: P | undefined | null): boolean { return !!a && !!b && a !== b && a.team >= 0 && a.team === b.team; }

  // ---------- public API ----------
  start(intervalMs = 1000 / 30): void {
    this.timer = setInterval(() => this.step(), intervalMs);
  }
  stop(): void { if (this.timer) clearInterval(this.timer); this.timer = null; }

  input(id: number, m: InputMsg): void {
    const p = this.players.get(id);
    if (!p || p.eliminated) return;
    if (p.queue.length < 6) p.queue.push({ seq: m.seq | 0, l: !!m.l, r: !!m.r, s: !!m.s, a: !!m.a, j: !!m.j, acts: (m.acts ?? []).slice(0, 4) });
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
    if (!this.members(this.bkey(p)).some((q) => q.connected)) this.bases.delete(this.bkey(p));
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
    if (this.prepLeft <= 0) this.sched.update(this.time, DT, this.hooks);
    this.elev.update(DT);

    for (const p of this.players.values()) {
      if (p.bot && p.queue.length === 0) { const o = botThink(this, p, this.tick); this.input(p.id, { seq: this.tick, ...o }); }
      this.stepPlayer(p);
    }
    this.stepItems();
    this.stepBullets();
    this.stepTraps();
    this.stepNades();
    this.stepPets();
    this.stepWorld();
    this.checkWin();
    this.broadcast();
    this.events = [];
  }

  private stepPlayer(p: P): void {
    if (p.eliminated) return;
    p.atkCd = Math.max(0, p.atkCd - DT);
    p.abilityCd = Math.max(0, p.abilityCd - DT);
    p.alarm = Math.max(0, p.alarm - DT);
    p.stun = Math.max(0, p.stun - DT);

    if (!p.alive) {
      p.queue.length = 0;
      const b = this.baseOf(p);
      if (b && this.time >= p.respawnAt) this.respawn(p, b);
      return;
    }

    // inputs: normally one per tick, catch up when the queue is backed up
    let msg = p.queue.shift();
    if (p.queue.length > 2) msg = p.queue.shift();
    if (msg) { p.held = { l: msg.l, r: msg.r, s: msg.s, a: msg.a, j: msg.j }; p.lastSeq = msg.seq; }
    const [mn, mx] = bounds(p.loc);
    if (p.searchT > 0 && (p.held.l || p.held.r || p.held.j)) this.cancelSearch(p);
    if (p.searchT > 0) p.lock = Math.max(p.lock, DT * 2);
    this.stepStatus(p);
    stepMove(p, p.held, mn, mx);
    if (p.z > 0) { /* airborne: no interaction until landing */ }
    if (p.lock <= 0 || p.searchT <= 0) {
      if (p.held.r && !p.held.l) p.face = 1;
      else if (p.held.l && !p.held.r) p.face = -1;
    }
    if (msg) for (const a of msg.acts) this.act(p, a);

    // timers
    if (p.searchT > 0) {
      p.searchT -= DT;
      if (p.searchT <= 0) this.finishSearch(p);
    }
    if (p.armorHp < p.armorMax) {
      const b = this.baseOf(p);
      if (b && b.lk === locKey(p.loc) && Math.abs(p.x - b.x) < 90) p.armorHp = Math.min(p.armorMax, p.armorHp + 20 * DT);
    }
    if (p.healT > 0) {
      p.healT -= DT;
      if (p.healT <= 0 && p.healAmt > 0) { p.hp = Math.min(MAX_HP, p.hp + p.healAmt); p.healAmt = 0; this.fx(locKey(p.loc), { k: 'heal', x: p.x, z: 0, id: p.id, n: 0 }); }
    }

    // LMB: attack with whatever is in hand (fist, tool or gun)
    const free = p.healT <= 0 && p.searchT <= 0 && p.lock <= 0.0001;
    p.parryT = Math.max(0, p.parryT - DT);
    if (p.held.a && p.atkCd <= 0 && free && this.prepLeft <= 0) this.attack(p);
  }

  private respawn(p: P, b: Base): void {
    const [mn, mx] = bounds(b.loc);
    p.alive = true; p.hp = MAX_HP; p.loc = { ...b.loc };
    p.x = clamp(b.x + (this.rng() < 0.5 ? -1 : 1) * 30, mn + 4, mx - 4);
    p.z = 0; p.vz = 0; p.kb = 0; p.lock = 0.3; p.stam = STAM_MAX; p.exh = false;
    p.weapons = new Set(['fist']); p.cur = 'fist'; p.st.clear();
    this.fx(locKey(p.loc), { k: 'place', x: p.x, z: 0, id: p.id, v: 'respawn' });
  }

  // ---------- actions ----------
  private act(p: P, a: Act): void {
    if (!p.alive || this.ended) return;
    if (a === 'e') this.pickUp(p);
    else if (a === 'w' || a === 's') this.vertical(p, a === 'w' ? 'up' : 'down');
    else if (a === 'f') this.use(p);
    else if (a === 'b') this.baseAct(p);
    else if (a === 'q') this.ability(p);
    else if (a === 'h') this.heal(p);
    else if (a === 'u') this.useItem(p);
    else if (a === 'g') this.throwItem(p);
    else if (a === 't') this.placeTrap(p);
    else if (a === 'r') p.cur = p.cycle();
    else if (a === 'z' || a === 'x' || a === 'c' || a === 'v') {
      const w = p.slot(a);
      if (w) p.cur = w;
    } else if (p.loc.t === 'e' && a >= '1' && a <= '9') {
      if (this.elev.press(Number(a))) this.fx('e', { k: 'btn', x: 0, z: 0, n: Number(a) });
    }
  }

  /** E: pick up the nearest item lying on the ground. */
  private pickUp(p: P): void {
    const it = this.itemTarget(p);
    if (!it || !this.take(p, it)) return;
    this.items.splice(this.items.indexOf(it), 1);
  }

  private itemTarget(p: P): Item | null {
    const lk = locKey(p.loc);
    let best: Item | null = null; let bd = Infinity;
    for (const it of this.items) {
      if (it.loc !== lk || it.z > 10) continue;
      if (it.noPick > this.time && it.noPickBy === p.id) continue;
      const d = Math.abs(it.x - p.x);
      if (d <= ITEM_REACH && d < bd) { bd = d; best = it; }
    }
    return best;
  }

  /** W goes up, S goes down: through doors, in and out of the elevator, and calls the car. */
  /** Is there a door, shaft or elevator exit under the player? (Space uses it too.) */
  private doorAt(p: P): boolean {
    const l = p.loc;
    if (l.t === 'c') return p.x < SHAFT_W + 6 || (l.f !== this.roof && DOOR_XS.some((dx) => Math.abs(dx - p.x) < DOOR_HW + 6));
    if (l.t === 'r') return Math.abs(p.x - ROOM_DOOR_X) < ROOM_DOOR_HW + 6;
    return this.elev.doorsOpen;
  }

  /** W goes up, S goes down, Space (any) does the sensible thing: through doors, in and out of the elevator, calls the car. */
  private vertical(p: P, dir: 'up' | 'down' | 'any'): boolean {
    const l = p.loc;
    if (l.t === 'c') {
      if (p.x < SHAFT_W + 6) {
        if (this.elev.doorsOpen && this.elev.floor === l.f) {
          p.loc = { t: 'e', f: 0, r: 0 }; p.x = 30 + this.rng() * 100; p.z = 0; p.vz = 0; p.kb = 0;
          this.fx(`c${l.f}`, { k: 'door', x: 20, z: 0, id: p.id, v: 'elev' });
        } else this.elev.call(l.f, dir);
        return true;
      }
      if (dir === 'down' || l.f === this.roof) return false;
      const di = DOOR_XS.findIndex((dx) => Math.abs(dx - p.x) < DOOR_HW + 6);
      if (di < 0) return false;
      const room = this.rooms.get(`r${l.f}-${di}`);
      if (room?.locked) {
        if (p.has('key') > 0) { p.inv.key--; room.locked = false; this.fx(`c${l.f}`, { k: 'unlock', x: DOOR_XS[di], z: 0, id: p.id, v: 'key' }); }
        else if (p.weapons.has('crowbar')) { room.locked = false; this.fx(`c${l.f}`, { k: 'unlock', x: DOOR_XS[di], z: 0, id: p.id, v: 'crowbar' }); }
        else { this.fx(`c${l.f}`, { k: 'locked', x: DOOR_XS[di], z: 0, id: p.id }); return true; }
      }
      this.fx(`c${l.f}`, { k: 'door', x: DOOR_XS[di], z: 0, id: p.id, v: 'open' });
      p.loc = { t: 'r', f: l.f, r: di }; p.x = ROOM_DOOR_X; p.z = 0; p.vz = 0; p.kb = 0;
      return true;
    }
    if (l.t === 'r') {
      if (dir === 'up' || Math.abs(p.x - ROOM_DOOR_X) >= ROOM_DOOR_HW + 6) return false;
      p.loc = corridor(l.f); p.x = DOOR_XS[l.r]; p.z = 0; p.vz = 0; p.kb = 0;
      this.fx(locKey(p.loc), { k: 'door', x: p.x, z: 0, id: p.id, v: 'close' });
      return true;
    }
    if (!this.elev.doorsOpen) return false;
    const f = this.elev.floor;
    p.loc = corridor(f); p.x = 24 + this.rng() * 20; p.z = 0; p.vz = 0; p.kb = 0;
    this.fx(locKey(p.loc), { k: 'door', x: 20, z: 0, id: p.id, v: 'exit' });
    return true;
  }

  private hasLostBase(p: P): boolean { return p.place > 0; }

  /** Where a base may stand: own floor, corridor or room, away from doors and from other bases. */
  private canPlace(p: P, x = p.x): boolean {
    const l = p.loc;
    if (this.baseOf(p) || this.hasLostBase(p) || (l.t !== 'c' && l.t !== 'r') || !this.members(this.bkey(p)).some((q) => q.floor === l.f)) return false;
    if (l.t === 'c') {
      if (x < SHAFT_W + 50 || x > CORRIDOR_W - 60 || DOOR_XS.some((d) => Math.abs(d - x) < 30)) return false;
    } else if (x < 30 || x > ROOM_W - 30 || Math.abs(x - ROOM_DOOR_X) < 40) return false;
    const lk = locKey(l);
    for (const b of this.bases.values()) if (b.lk === lk && Math.abs(b.x - x) < 40) return false;
    return true;
  }

  private placeBase(p: P, x = p.x): void {
    this.bases.set(this.bkey(p), { key: this.bkey(p), owner: p.id, floor: p.loc.f, loc: { ...p.loc }, lk: locKey(p.loc), x, hp: CORE_HP, mhp: CORE_HP, lvl: 0 });
    this.fx(locKey(p.loc), { k: 'place', x, z: 0, id: p.id, v: 'core' });
  }

  private autoPlaceBases(): void {
    for (const p of this.players.values()) {
      if (p.eliminated || this.baseOf(p)) continue;
      if (this.canPlace(p)) { this.placeBase(p); continue; }
      const save = { loc: p.loc, x: p.x };
      p.loc = corridor(p.floor);
      for (let x = 200 + (p.id % 5) * 50; x < CORRIDOR_W - 60; x += 45) {
        if (this.canPlace(p, x)) { this.placeBase(p, x); break; }
      }
      p.loc = save.loc; p.x = save.x;
    }
  }

  /** The piece of furniture F would search right now. */
  private searchTarget(p: P): Furn | null {
    if (p.loc.t !== 'r') return null;
    const list = this.furn.get(locKey(p.loc)) ?? [];
    let best: Furn | null = null; let bd = Infinity;
    for (const f of list) {
      const d = Math.abs(f.x - p.x);
      if (d <= (FURN_DEF[f.t]?.w ?? 20) / 2 + 8 && d < bd && !f.busy && this.time >= f.readyAt) { bd = d; best = f; }
    }
    return best;
  }

  /** F: search furniture, go through a door, call or enter the elevator, leave it. */
  private use(p: P): void {
    if (p.z > 0) return;
    const f = this.searchTarget(p);
    if (f) {
      f.busy = true; p.searchFurn = f; p.searchT = p.searchMax; p.lock = p.searchMax;
      this.fx(locKey(p.loc), { k: 'search', x: f.x, z: 0, id: p.id });
      return;
    }
    if (this.doorAt(p)) this.vertical(p, 'any');
  }

  /** B: put the base down where you stand, or add scrap to it. In 2v2 the base is shared by both teammates. */
  private baseAct(p: P): void {
    if (!this.baseOf(p) && this.canPlace(p)) { this.placeBase(p); return; }
    this.fortify(p);
  }

  private canFortify(p: P): boolean {
    const b = this.baseOf(p);
    return !!b && locKey(p.loc) === b.lk && Math.abs(p.x - b.x) <= 70 && p.scrap >= 1 && b.lvl < MAX_FORT;
  }

  private fortify(p: P): void {
    if (!this.canFortify(p)) return;
    const b = this.baseOf(p)!;
    p.scrap--; b.lvl++; b.mhp += FORTIFY_HP; b.hp += FORTIFY_HP;
    this.fx(b.lk, { k: 'plate', x: b.x, z: 0, id: p.id });
  }

  private heal(p: P): void {
    if (p.healT > 0) return;
    const needHp = p.hp < MAX_HP; const needSt = p.stam < STAM_MAX - 5;
    if (!needHp && !needSt) return;
    const lk = locKey(p.loc);
    if (needHp && p.medkit > 0 && (p.hp <= 50 || (p.bandage === 0 && p.mandarin === 0))) {
      p.medkit--; p.hp = Math.min(MAX_HP, p.hp + 50); p.healT = 1; p.healAmt = 0;
      this.fx(lk, { k: 'heal', x: p.x, z: 0, id: p.id, n: 50 });
    } else if (needHp && p.bandage > 0) {
      p.bandage--; p.healT = 3; p.healAmt = 15;
      this.fx(lk, { k: 'heal', x: p.x, z: 0, id: p.id, n: -1 });
    } else if (p.mandarin > 0) {
      p.mandarin--; this.addTrap(p, 'peel'); p.hp = Math.min(MAX_HP, p.hp + 5); p.stam = Math.min(STAM_MAX, p.stam + MANDARIN_STAM); p.healT = 0.4;
      if (p.exh && p.stam >= 25) p.exh = false;
      this.fx(lk, { k: 'heal', x: p.x, z: 0, id: p.id, n: 5 });
    }
  }

  private ability(p: P): void {
    const s = p.set;
    if (!s || p.abilityCd > 0) return;
    const lk = locKey(p.loc);
    if (s === 'santa') {
      p.abilityCd = SANTA_GIFT_CD;
      const [mn, mx] = bounds(p.loc);
      this.addItem(lk, 'gift', clamp(p.x + p.face * 16, mn, mx));
      this.fx(lk, { k: 'ability', x: p.x, z: 0, id: p.id, v: 'santa' });
    } else if (s === 'reindeer') {
      if (p.pet || this.time < p.petRespawnAt) return;
      p.pet = { hp: PET_HP, x: p.x + p.face * 14, z: 0, f: p.face, cd: 0 };
      this.fx(lk, { k: 'summon', x: p.x, z: 0, id: p.id });
    }
  }

  /** Outline for the client: what E or Space will act on, in priority order. */
  private targetFor(p: P): Target | null {
    const it = this.itemTarget(p);
    if (it) return { k: 'item', x: it.x, w: 14, h: 14, z: it.z, v: it.k };
    const f = this.searchTarget(p);
    if (f) { const d = FURN_DEF[f.t]; return { k: 'furn', x: f.x, w: d.w + 4, h: d.h + 4 }; }
    if (p.loc.t === 'c') {
      if (p.x < SHAFT_W + 6) return { k: 'shaft', x: 28, w: 40, h: 58 };
      const di = DOOR_XS.findIndex((dx) => Math.abs(dx - p.x) < DOOR_HW + 6);
      if (di >= 0 && p.loc.f !== this.roof) return { k: 'door', x: DOOR_XS[di], w: DOOR_HW * 2 + 6, h: 60 };
    } else if (p.loc.t === 'r' && Math.abs(p.x - ROOM_DOOR_X) < ROOM_DOOR_HW + 6) return { k: 'door', x: ROOM_DOOR_X, w: ROOM_DOOR_HW * 2 + 6, h: 60 };
    return null;
  }


  // ---------- statuses ----------
  addStatus(t: P, k: StatusId, secs: number): void {
    if (!t.alive) return;
    if (k === 'stun') t.lock = Math.max(t.lock, secs);
    t.st.set(k, Math.max(t.st.get(k) ?? 0, secs));
    if (k === 'stun' || k === 'blind') this.cancelSearch(t);
  }

  private stepStatus(p: P): void {
    let spd = 1;
    for (const [k, left] of [...p.st]) {
      if (k === 'bleed') {
        p.bleedAcc += BLEED_DPS * DT;
        if (p.bleedAcc >= 1) {
          p.bleedAcc -= 1; p.hp -= 1;
          this.fx(locKey(p.loc), { k: 'hit', x: p.x, z: p.z + 10, n: 1, id: p.id, v: 'bleed' });
          if (p.hp <= 0) { this.kill(p, this.players.get(p.lastHit) ?? null); return; }
        }
      }
      const rest = left - DT;
      if (rest <= 0) {
        p.st.delete(k);
        if (k === 'pain') this.addStatus(p, 'hang', 5);
        if (k === 'coffee') this.addStatus(p, 'crash', 4);
      } else if (k !== 'shield') p.st.set(k, rest);
      const m = STATUS_SPEED[k]; if (m) spd *= m;
    }
    const ev = this.sched.cur;
    if (ev?.k === 'flood' && ev.st === 'on' && p.loc.t !== 'e') spd *= FLOOD_SPEED;
    p.spd = spd;
  }

  /** U: medicine and buffs, the first one that makes sense. */
  private useItem(p: P): void {
    if (p.healT > 0) return;
    const lk = locKey(p.loc);
    for (const k of USE_ORDER) {
      if (p.has(k) < 1) continue;
      if (k === 'valerian' && !p.st.has('stun') && !p.st.has('blind')) continue;
      if (k === 'greenka' && !p.st.has('bleed')) continue;
      if (k === 'painkiller' && p.st.has('pain')) continue;
      if (k === 'olivier' && p.hp > MAX_HP - 15) continue;
      if (k === 'holodets' && p.st.has('shield')) continue;
      if (k === 'ascorbic' && p.st.has('haste')) continue;
      if (k === 'coffee' && p.st.has('coffee')) continue;
      p.inv[k]--;
      p.healT = 0.3; p.healAmt = 0;
      if (k === 'valerian') { p.st.delete('stun'); p.st.delete('blind'); p.lock = 0; }
      else if (k === 'greenka') p.st.delete('bleed');
      else if (k === 'painkiller') { this.addStatus(p, 'pain', 10); p.st.delete('hang'); }
      else if (k === 'ascorbic') this.addStatus(p, 'haste', 15);
      else if (k === 'coffee') { this.addStatus(p, 'coffee', 20); p.st.delete('crash'); }
      else if (k === 'olivier') { p.healT = 4; p.healAmt = 40; }
      else if (k === 'holodets') p.st.set('shield', 9999);
      this.fx(lk, { k: 'use', x: p.x, z: 0, id: p.id, v: k });
      return;
    }
  }

  // ---------- traps and throwables ----------
  private addTrap(p: P, k: TrapKind): void {
    const lk = locKey(p.loc);
    if (p.loc.t === 'e' || this.traps.filter((t) => t.loc === lk && Math.abs(t.x - p.x) < 10).length) return;
    const info = TRAP_INFO[k];
    this.traps.push({ id: this.nextId++, loc: lk, x: p.x, k, owner: p.id, armAt: this.time + info.arm, dieAt: this.time + info.ttl });
  }

  private placeTrap(p: P): void {
    if (p.healT > 0 || p.loc.t === 'e' || p.z > 0) return;
    const k = TRAP_ORDER.find((t) => p.has(t) > 0);
    if (!k) return;
    const lk = locKey(p.loc);
    if (this.traps.some((t) => t.loc === lk && Math.abs(t.x - p.x) < 10)) return;
    p.inv[k]--;
    this.addTrap(p, k.slice(5) as TrapKind);
    this.fx(lk, { k: 'use', x: p.x, z: 0, id: p.id, v: 'trap' });
  }

  private stepTraps(): void {
    if (!this.traps.length) return;
    this.traps = this.traps.filter((tr) => this.time < tr.dieAt);
    for (const tr of [...this.traps]) {
      if (this.time < tr.armAt) continue;
      for (const t of this.players.values()) {
        if (!t.alive || t.z > 4 || locKey(t.loc) !== tr.loc || Math.abs(t.x - tr.x) > 7) continue;
        const owner = this.players.get(tr.owner);
        if (t.id === tr.owner || this.allied(owner, t)) continue;
        this.springTrap(tr, t, owner ?? null);
        break;
      }
    }
  }

  private springTrap(tr: Trap, t: P, owner: P | null): void {
    const fight = this.startedFight();
    this.fx(tr.loc, { k: 'trap', x: tr.x, z: 0, id: t.id, v: tr.k });
    if (tr.k === 'puddle' || tr.k === 'peel') {
      t.kb += (t.held.l ? -1 : t.held.r ? 1 : t.face) * 240;
      this.addStatus(t, 'slip', 0.7); t.lock = Math.max(t.lock, 0.5);
      if (tr.k === 'peel') this.traps = this.traps.filter((x) => x !== tr);
      return;
    }
    if (tr.k === 'mouse') {
      if (fight) this.damagePlayer(t, MOUSE_DMG, owner, 0);
      this.addStatus(t, 'stun', 1.0);
    } else {
      this.addStatus(t, 'stun', 0.8);
      const b = owner ? this.baseOf(owner) : undefined;
      if (owner) owner.alarm = 5;
      void b;
    }
    this.traps = this.traps.filter((x) => x !== tr);
  }

  private throwItem(p: P): void {
    if (p.healT > 0 || p.lock > 0 || !this.startedFight()) return;
    const k = THROW_ORDER.find((t) => p.has(t) > 0) as Nade['k'] | undefined;
    if (!k) return;
    p.inv[k]--;
    const lk = locKey(p.loc);
    this.nades.push({ id: this.nextId++, loc: lk, x: p.x + p.face * 8, d: p.face, k, owner: p.id, t: THROW_INFO[k].fuse, v: THROW_INFO[k].speed });
    this.fx(lk, { k: 'throw', x: p.x, z: 8, id: p.id, v: k, f: p.face });
  }

  private stepNades(): void {
    if (!this.nades.length) return;
    const keep: Nade[] = [];
    for (const n of this.nades) {
      n.t -= DT;
      const [mn, mx] = bounds({ t: n.loc[0] as 'c' | 'r' | 'e', f: 0, r: 0 });
      n.x = clamp(n.x + n.d * n.v * DT, mn, mx);
      n.v = Math.max(0, n.v - 260 * DT);
      if (n.t > 0) { keep.push(n); continue; }
      this.explode(n);
    }
    this.nades = keep;
  }

  private explode(n: Nade): void {
    const info = THROW_INFO[n.k];
    const owner = this.players.get(n.owner) ?? null;
    this.fx(n.loc, { k: 'boom', x: n.x, z: 4, id: n.owner, v: n.k });
    for (const t of this.players.values()) {
      if (!t.alive || locKey(t.loc) !== n.loc) continue;
      const d = Math.abs(t.x - n.x);
      if (d > info.radius) continue;
      const dir: 1 | -1 = t.x >= n.x ? 1 : -1;
      if (n.k === 'flashbang') this.addStatus(t, 'blind', d < info.radius * 0.5 ? 2.5 : 1.5);
      else if (n.k === 'champagne') { this.addStatus(t, 'blind', 1.5); t.kb += dir * 260; }
      else if (!this.allied(owner, t) && t !== owner) this.damagePlayer(t, PETARD_DMG, owner, dir * 150);
    }
    if (n.k === 'petard') {
      for (const b of this.bases.values()) {
        if (b.lk !== n.loc || this.allied(owner, this.players.get(b.owner)) || b.owner === n.owner || Math.abs(b.x - n.x) > info.radius + CORE_HW) continue;
        if (owner) this.damageCore(b, PETARD_CORE, owner);
      }
    }
  }

  // ---------- events ----------
  private hooks = {
    warn: (k: EventKind): void => { this.fx('*', { k: 'ability', x: 0, z: 0, v: 'ev-warn', n: 0, id: 0 }); void k; },
    start: (k: EventKind): void => {
      this.fx('*', { k: 'ability', x: 0, z: 0, v: `ev-${k}` });
      if (k === 'blackout') this.elev.hold(EVENT_DEFS.blackout.dur, 'blackout');
      else if (k === 'stuck') this.elev.hold(EVENT_DEFS.stuck.dur, 'stuck');
      else if (k === 'chimes') { this.chimeGift = 0; this.dropChimeGifts(); }
    },
    end: (k: EventKind): void => {
      this.fx('*', { k: 'ability', x: 0, z: 0, v: `ev-end-${k}` });
      if (k === 'blackout' || k === 'stuck') this.elev.release();
    },
  };

  private dropChimeGifts(): void {
    const floors = Array.from({ length: this.nFloors - 1 }, (_, i) => i + 1);
    const f = this.pick(floors);
    this.addItem(`c${f}`, 'gift', 80 + this.rng() * (CORRIDOR_W - 160), 0, true);
    this.fx(`c${f}`, { k: 'chime', x: 0, z: 0 });
  }

  /** Test and debug helper: start an event right now. */
  forceEvent(k: EventKind): void { this.sched.force(k, this.hooks); }

  /** How far this player can see: blinded players and a blackout shrink it to a lantern's glow. */
  private visOf(p: P): number {
    if (p.st.has('blind')) return BLIND_VIS;
    const ev = this.sched.cur;
    if (ev?.k === 'blackout' && ev.st === 'on' && p.loc.t !== 'e') return DARK_VIS;
    return Infinity;
  }

  // ---------- combat ----------
  get fightOn(): boolean { return this.prepLeft <= 0; }
  canPlaceBase(p: P): boolean { return this.canPlace(p); }
  private startedFight(): boolean { return this.prepLeft <= 0; }

  private attack(p: P): void {
    const wid = p.curWeapon();
    const w = WEAPONS[wid];
    const lk = locKey(p.loc);
    if (w.ammo && p.ammo < (w.ammoCost ?? 1)) { p.atkCd = 0.35; this.fx(lk, { k: 'empty', x: p.x, z: 0, id: p.id }); return; }
    p.atkCd = w.cd;
    if (w.ammo) p.ammo -= w.ammoCost ?? 1;
    if (p.st.has('coffee')) p.atkCd *= 0.7;
    if (wid === 'pan') p.parryT = PAN_PARRY;
    if (wid === 'crowbar' && p.loc.t === 'e' && this.elev.holdKind === 'stuck') { this.elev.release(); this.sched.stop(this.hooks); this.fx('e', { k: 'unlock', x: 80, z: 0, id: p.id, v: 'elev' }); }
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
      if (t === p || this.allied(p, t) || !t.alive || locKey(t.loc) !== lk) continue;
      if (t.x + PLAYER_HW < lo || t.x - PLAYER_HW > hi || Math.abs(t.z - p.z) > 18) continue;
      this.damagePlayer(t, w.dmg, p, p.face * w.kb, wid);
      hitSomething = true;
      if (wid === 'extinguisher') this.addStatus(t, 'slow', 2);
    }
    for (const o of this.players.values()) {
      const pet = o.pet;
      if (!pet || o === p || this.allied(p, o) || locKey(o.loc) !== lk) continue;
      if (pet.x + 6 < lo || pet.x - 6 > hi || Math.abs(pet.z - p.z) > 16) continue;
      this.damagePet(o, w.dmg, p.face * w.kb * 0.5);
      hitSomething = true;
    }
    this.meleeBase(p, w, lo, hi);
    void hitSomething;
  }

  private meleeBase(p: P, w: (typeof WEAPONS)[WeaponId], lo: number, hi: number): void {
    const lk = locKey(p.loc);
    for (const b of this.bases.values()) {
      if (b.lk !== lk || b.owner === p.id || this.allied(p, this.players.get(b.owner)) || b.x + CORE_HW < lo || b.x - CORE_HW > hi) continue;
      if (w.core > 0) this.damageCore(b, w.core, p);
      else this.fx(lk, { k: 'metal', x: b.x, z: 14, id: p.id, n: 0 });
    }
  }

  private alertOwner(b: Base): void {
    for (const o of this.members(b.key)) o.alarm = 5;
  }

  private damageCore(b: Base, dmg: number, by: P): void {
    if (dmg <= 0) return;
    b.hp -= dmg;
    this.alertOwner(b);
    this.fx(b.lk, { k: 'core', x: b.x, z: 12, n: dmg, id: by.id });
    if (b.hp <= 0) {
      this.bases.delete(b.key);
      by.bases++;
      for (const o of this.members(b.key)) {
        o.place = 1; // base lost: no more respawns
        if (!o.alive) this.eliminate(o);
      }
      this.fx('*', { k: 'coreDestroyed', x: b.x, z: 0, id: b.owner, n: b.floor });
    }
  }

  damagePlayer(t: P, dmg: number, by: P | null, kb: number, w?: WeaponId): void {
    if (!t.alive || this.ended || !this.startedFight() || this.allied(by, t)) return;
    if (t.st.has('shield') && w && !WEAPONS[w].melee) {
      t.st.delete('shield');
      this.fx(locKey(t.loc), { k: 'parry', x: t.x, z: t.z + 12, id: t.id, v: 'jelly' });
      return;
    }
    let mult = 1;
    if (this.sched.cur?.k === 'chimes' && this.sched.cur.st === 'on') mult *= CHIMES_DMG_MULT;
    if (t.st.has('pain')) { mult *= PAIN_DMG_MULT; kb = 0; }
    const real = Math.max(1, Math.round(dmg * mult));
    if (by) t.lastHit = by.id;
    const soak = Math.min(t.armorHp, real);
    t.armorHp -= soak;
    t.hp -= real - soak;
    t.kb += kb;
    t.stun = 0.2;
    if (t.searchT > 0) this.cancelSearch(t);
    this.fx(locKey(t.loc), { k: 'hit', x: t.x, z: t.z + 12, n: real, id: t.id, w, f: kb >= 0 ? 1 : -1 });
    if (t.hp <= 0) { this.kill(t, by); return; }
    if (w) this.onHitStatus(t, w);
  }

  /** Weapon side effects: bleeding, stun, cold. */
  private onHitStatus(t: P, w: WeaponId): void {
    const r = this.rng();
    if (w === 'poker' && r < 0.35) this.addStatus(t, 'bleed', 5);
    else if ((w === 'pistol' || w === 'shotgun') && r < (w === 'shotgun' ? 0.45 : 0.2)) this.addStatus(t, 'bleed', 4);
    else if (w === 'sledge' && r < 0.3) this.addStatus(t, 'stun', 0.9);
    else if (w === 'pan' && r < 0.25) this.addStatus(t, 'stun', 0.5);
    else if (w === 'snowball' && r < 0.2) this.addStatus(t, 'cold', 4);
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
    t.st.clear(); t.parryT = 0;
    t.pet = null;
    t.respawnAt = this.time + RESPAWN_TIME;
    t.spec = by && by.alive ? by.id : 0;
    if (!this.baseOf(t)) this.eliminate(t);
  }

  /** Everything the player carries bursts out, hops and lands spread along the floor. */
  private dropLoot(t: P): void {
    const lk = locKey(t.loc);
    const list: string[] = [];
    const add = (k: string, n = 1): void => { for (let i = 0; i < n; i++) list.push(k); };
    add('scrap', t.scrap); add('ammo', Math.ceil(t.ammo / 6)); add('bandage', t.bandage); add('medkit', t.medkit); add('mandarin', t.mandarin);
    if (t.weapons.has('pistol')) add('pistol');
    if (t.weapons.has('sledge')) add('sledge');
    for (const w of EXTRA_WEAPONS) if (t.weapons.has(w)) add(w);
    for (const k of INV_KINDS) add(k, t.has(k));
    t.inv = {};
    if (t.outfit) add(`${t.outfit}_outfit`);
    if (t.hat) add(`${t.hat}_hat`);
    const reach = 45 + list.length * 3;
    list.forEach((k, i) => {
      const vx = (((i * 0.618) % 1) - 0.5) * 2 * reach + (this.rng() - 0.5) * 12;
      this.addItem(lk, k, t.x, t.id, vx);
    });
    t.scrap = 0; t.ammo = 0; t.bandage = 0; t.medkit = 0; t.mandarin = 0;
    t.outfit = null; t.hat = null; t.armorHp = 0;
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
    const room = this.rooms.get(lk);
    const theme = room?.theme ?? 'plain';
    if (f.t === 'fusebox' && this.sched.cur?.k === 'blackout' && this.sched.cur.st === 'on') {
      this.sched.stop(this.hooks);
      this.fx('*', { k: 'ability', x: 0, z: 0, v: 'lights', id: p.id });
    }
    const wasLocked = !!room?.vault;
    const n = 1 + (this.rng() < 0.4 ? 1 : 0) + (wasLocked ? LOCKED_BONUS_ITEMS : 0);
    for (let i = 0; i < n; i++) this.addItem(lk, this.rollLoot(true, theme, wasLocked), f.x, 0, true);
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
      let hitAt = Infinity; let kind: 'p' | 'pet' | 'core' | 'wall' | null = null;
      let tp: P | null = null; let tb: Base | null = null;
      const consider = (px: number, k: typeof kind, set: () => void): void => {
        const d = Math.abs(px - x0);
        if (d < hitAt) { hitAt = d; kind = k; set(); }
      };
      const loc = b.loc;
      let reflected = false;
      const [mn, mx] = loc[0] === 'c' ? [8, CORRIDOR_W - 8] : loc[0] === 'r' ? [8, ROOM_W - 8] : [10, CAR_W - 10];
      if (x1 < mn) consider(mn, 'wall', () => {}); else if (x1 > mx) consider(mx, 'wall', () => {});
      for (const t of this.players.values()) {
        if (t.id === b.owner || this.allied(this.players.get(b.owner), t) || !t.alive || locKey(t.loc) !== loc) continue;
        if (t.x + PLAYER_HW < lo || t.x - PLAYER_HW > hi || b.z < t.z || b.z > t.z + PLAYER_H) continue;
        if (t.parryT > 0 && t.face === -b.d) { // frying pan: the bullet flies back
          b.d = (-b.d) as 1 | -1; b.owner = t.id; b.dist = 0; reflected = true;
          this.fx(loc, { k: 'parry', x: t.x, z: b.z, id: t.id, v: 'pan', f: b.d });
          continue;
        }
        consider(t.x, 'p', () => { tp = t; });
      }
      for (const o of this.players.values()) {
        const pet = o.pet;
        if (!pet || o.id === b.owner || this.allied(this.players.get(b.owner), o) || locKey(o.loc) !== loc) continue;
        if (pet.x + 6 < lo || pet.x - 6 > hi || b.z > pet.z + 14) continue;
        consider(pet.x, 'pet', () => { tp = o; });
      }
      for (const base of this.bases.values()) {
        if (base.lk !== loc || base.owner === b.owner || this.allied(this.players.get(b.owner), this.players.get(base.owner))) continue;
        if (base.x + CORE_HW >= lo && base.x - CORE_HW <= hi && b.z < 26) consider(b.d === 1 ? base.x - CORE_HW : base.x + CORE_HW, 'core', () => { tb = base; });
      }
      if (reflected) { b.x += b.d * 2; keep.push(b); continue; }
      b.dist += sp;
      if (kind) {
        const hx = x0 + b.d * hitAt;
        const att = this.players.get(b.owner);
        if (kind === 'p' && tp && att) { if (this.startedFight()) this.damagePlayer(tp, w.dmg, att, b.d * w.kb, b.w); }
        else if (kind === 'pet' && tp && this.startedFight()) this.damagePet(tp, w.dmg, b.d * w.kb);
        else if (kind === 'core' && tb) {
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
        if (t === p || this.allied(p, t) || !t.alive || locKey(t.loc) !== lk) continue;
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

  /** Tossed items hop, bounce and settle. */
  private stepItems(): void {
    for (const it of this.items) {
      if (it.z <= 0 && it.vz === 0 && it.vx === 0) continue;
      it.vz -= GRAVITY * DT; it.z += it.vz * DT; it.x += it.vx * DT;
      const [mn, mx] = bounds({ t: it.loc[0] as 'c' | 'r' | 'e', f: 0, r: 0 });
      if (it.x < mn + 6 || it.x > mx - 6) { it.x = clamp(it.x, mn + 6, mx - 6); it.vx = -it.vx * 0.3; }
      if (it.z <= 0) {
        it.z = 0;
        if (Math.abs(it.vz) > 55) { it.vz = -it.vz * 0.38; it.vx *= 0.6; } else { it.vz = 0; it.vx = 0; }
      }
    }
  }

  private stepWorld(): void {
    // airdrop on the neutral roof
    if (this.prepLeft <= 0 && this.time >= this.nextAirdrop) {
      if (!this.items.some((i) => i.k === 'airdrop')) {
        this.addItem(`c${this.roof}`, 'airdrop', 120 + this.rng() * (CORRIDOR_W - 240), 0, true);
        this.fx('*', { k: 'ability', x: 0, z: 0, v: 'airdrop', n: this.roof });
      }
      this.nextAirdrop = this.time + AIRDROP_EVERY;
    }
    const ev = this.sched.cur;
    if (ev?.k === 'chimes' && ev.st === 'on') { this.chimeGift += DT; if (this.chimeGift >= CHIMES_GIFT_EVERY) { this.chimeGift = 0; this.dropChimeGifts(); } }
    // gifts and corridor loot respawn, dropped items despawn
    if (this.tick % 30 === 0) {
      this.items = this.items.filter((i) => !(i.k === 'gift' && this.time - i.born > 60) && !(this.time - i.born > 300 && i.noPickBy));
      if (this.tick % 900 === 0) {
        for (let f = 1; f <= this.nFloors; f++) {
          const n = this.items.filter((i) => i.loc === `c${f}`).length;
          if (n < 4) this.spawnCorridorItem(f);
        }
      }
      if (this.time > MIDNIGHT_AT) {
        if (!this.midnightAnnounced) { this.midnightAnnounced = true; this.fx('*', { k: 'ability', x: 0, z: 0, v: 'midnight' }); }
        for (const b of this.bases.values()) b.hp = Math.max(Math.min(b.hp, 10), b.hp - 2);
      }
    }
  }

  private take(p: P, it: Item): boolean {
    const lk = locKey(p.loc);
    const ok = (): boolean => { this.fx(lk, { k: 'pickup', x: it.x, z: 0, id: p.id, v: it.k }); return true; };
    switch (it.k) {
      case 'scrap': if (p.scrap >= ITEM_MAX.scrap) return false; p.scrap++; return ok();
      case 'ammo': if (p.ammo >= AMMO_MAX) return false; p.ammo = Math.min(AMMO_MAX, p.ammo + 6); return ok();
      case 'bandage': if (p.bandage >= ITEM_MAX.bandage) return false; p.bandage++; return ok();
      case 'medkit': if (p.medkit >= MEDKIT_MAX) return false; p.medkit++; return ok();
      case 'mandarin': if (p.mandarin >= ITEM_MAX.mandarin) return false; p.mandarin++; return ok();
      case 'pistol': if (p.weapons.has('pistol')) { if (p.ammo >= AMMO_MAX) return false; p.ammo = Math.min(AMMO_MAX, p.ammo + 6); } else { p.weapons.add('pistol'); p.ammo = Math.min(AMMO_MAX, p.ammo + 8); } return ok();
      case 'sledge': if (p.weapons.has('sledge')) return false; p.weapons.add('sledge'); return ok();
      case 'shotgun': case 'crowbar': case 'pan': case 'poker': case 'extinguisher': {
        const w = it.k as WeaponId;
        if (p.weapons.has(w)) { if (w !== 'shotgun' || p.ammo >= AMMO_MAX) return false; p.ammo = Math.min(AMMO_MAX, p.ammo + 4); return ok(); }
        p.weapons.add(w); if (w === 'shotgun') p.ammo = Math.min(AMMO_MAX, p.ammo + 4);
        return ok();
      }
      case 'stash': {
        const n = 3 + (this.rng() < 0.5 ? 1 : 0);
        for (let i = 0; i < n; i++) this.addItem(lk, this.weighted(STASH_LOOT), it.x, p.id, (i - (n - 1) / 2) * 34);
        this.fx(lk, { k: 'gift', x: it.x, z: 0, id: p.id, v: 'stash' });
        return true;
      }
      case 'gift': {
        const n = 2 + (this.rng() < 0.5 ? 1 : 0);
        for (let i = 0; i < n; i++) this.addItem(lk, this.rollLoot(true), it.x, p.id, (i - (n - 1) / 2) * 38);
        this.fx(lk, { k: 'gift', x: it.x, z: 0, id: p.id });
        return true;
      }
      case 'airdrop': {
        // a supply crate: a pile of the good stuff
        const kinds = ['pistol', 'sledge', 'medkit', 'ammo', 'scrap', 'shotgun', 'olivier', 'holodets'];
        const n = 5;
        for (let i = 0; i < n; i++) this.addItem(lk, this.rng() < 0.5 ? this.rollLoot(true, 'plain', true) : this.pick(kinds), it.x, 0, (i - (n - 1) / 2) * 30);
        this.fx(lk, { k: 'gift', x: it.x, z: 0, id: p.id });
        return true;
      }
    }
    if ((INV_KINDS as string[]).includes(it.k)) {
      const cap = it.k === 'key' ? KEY_MAX : INV_MAX;
      if (p.has(it.k) >= cap) return false;
      p.inv[it.k] = p.has(it.k) + 1;
      return ok();
    }
    const sp = parseSetPiece(it.k);
    if (sp) {
      const cur = sp.slot === 'outfit' ? p.outfit : p.hat;
      if (cur === sp.set) return false;
      if (cur) this.addItem(lk, `${cur}_${sp.slot}`, p.x, p.id, true);
      if (sp.slot === 'outfit') p.outfit = sp.set; else p.hat = sp.set;
      if (!cur) p.armorHp = Math.min(p.armorMax, p.armorHp + ARMOR_PER_PIECE_HP);
      if (p.pet && p.set !== 'reindeer') p.pet = null;
      return ok();
    }
    return false;
  }

  // ---------- win ----------
  private checkWin(): void {
    if (this.ended || this.startCount < 2) return;
    const alive = [...this.players.values()].filter((p) => !p.eliminated);
    if (alive.length > 1) {
      // 2v2: the match ends when only one team has players left
      if (!(alive[0].team >= 0 && alive.every((p) => p.team === alive[0].team))) return;
    }
    this.finish(alive[0]?.id ?? null);
  }

  private finish(winner: number | null): void {
    this.ended = true;
    this.stop();
    const total = this.players.size;
    const wt = winner !== null ? this.players.get(winner)?.team ?? -1 : -1;
    const results: ResultEntry[] = [...this.players.values()].map((p) => {
      let place = 1;
      const wins = p.id === winner || (wt >= 0 && p.team === wt);
      if (!wins) { const idx = this.outOrder.indexOf(p.id); place = total - (idx < 0 ? 0 : idx); if (wt >= 0) place = Math.max(3, place); }
      return { id: p.id, name: p.name, color: p.color, place, kills: p.kills, bases: p.bases, team: p.team };
    }).sort((a, b) => a.place - b.place);
    const msg: ServerMsg = { t: 'end', winner, team: wt, results };
    for (const p of this.players.values()) if (p.connected) p.send(msg);
    this.opts.onEnd?.(winner, results);
  }

  // ---------- network ----------
  private broadcast(): void {
    for (const p of this.players.values()) {
      if (!p.connected || p.bot) continue;
      p.send(this.snapshotFor(p));
    }
  }

  snapshotFor(p: P): Snapshot {
    let view: P = p;
    if (!p.alive) {
      const t = this.players.get(p.spec);
      if (!p.eliminated && p.spec === 0) view = p;
      else if (t && t.alive) view = t;
      else if (p.eliminated || !this.baseOf(p)) {
        const any = [...this.players.values()].find((o) => o.alive);
        if (any) view = any;
      }
    }
    const vl = locKey(view.loc);
    const vis = this.visOf(view);
    const near = (x: number, o?: P): boolean => vis === Infinity || o === view || Math.abs(x - view.x) <= vis;
    const players = [...this.players.values()].filter((o) => o.alive && locKey(o.loc) === vl && near(o.x, o)).map((o) => ({
      id: o.id, x: r1(o.x), z: r1(o.z), f: o.face, hp: o.hp, o: o.outfit, h: o.hat, w: o.curWeapon(), st: [...o.st.keys()],
      stun: o.stun > 0, heal: o.healT > 0, search: o.searchT > 0,
    }));
    const pets = [...this.players.values()].filter((o) => o.pet && locKey(o.loc) === vl && near(o.pet.x)).map((o) => ({
      id: o.id, x: r1(o.pet!.x), z: r1(o.pet!.z), f: o.pet!.f, hp: o.pet!.hp,
    }));
    const items = this.items.filter((i) => i.loc === vl && near(i.x)).map((i) => ({ id: i.id, k: i.k, x: r1(i.x), z: r1(i.z) }));
    const bullets = this.bullets.filter((b) => b.loc === vl && near(b.x)).map((b) => ({ id: b.id, x: r1(b.x), z: r1(b.z), d: b.d, k: b.w }));
    const bases: BaseView[] = [];
    for (const b of this.bases.values()) if (b.lk === vl) bases.push({ o: b.owner, x: b.x, hp: b.hp, mhp: b.mhp, lvl: b.lvl });
    const furn = (this.furn.get(vl) ?? []).map((f) => ({ x: f.x, t: f.t, ready: this.time >= f.readyAt && !f.busy }));
    const traps: TrapView[] = this.traps.filter((t) => t.loc === vl && (t.owner === p.id || Math.abs(t.x - view.x) < TRAP_REVEAL || t.k === 'puddle')).map((t) => ({ id: t.id, k: t.k, x: r1(t.x), own: t.owner === p.id }));
    const nades: NadeView[] = this.nades.filter((n) => n.loc === vl).map((n) => ({ id: n.id, k: n.k, x: r1(n.x) }));
    const rooms: RoomView[] = vl[0] === 'c' ? Array.from({ length: ROOMS_PER_FLOOR }, (_, i) => { const r = this.rooms.get(`r${vl.slice(1)}-${i}`); return { th: r?.theme ?? 'plain', lk: !!r?.locked }; }) : [];
    const theme = vl[0] === 'r' ? this.rooms.get(vl)?.theme ?? 'plain' : '';
    const myBase = this.baseOf(p);
    const set = p.set;
    const you: YouState = {
      alive: p.alive, eliminated: p.eliminated, respawn: Math.max(0, r1(p.respawnAt - this.time)), hp: Math.max(0, p.hp), mhp: MAX_HP, armor: Math.ceil(p.armorHp), armorMax: p.armorMax,
      loc: locKey(p.loc), x: r1(p.x), z: r1(p.z), vz: r1(p.vz), kb: r1(p.kb), lock: Math.round(p.lock * 1000) / 1000, f: p.face,
      canPlace: p.alive && this.canPlace(p), canFort: p.alive && this.canFortify(p), stam: r1(p.stam), exh: p.exh, rd: Math.round(p.rd * 100) / 100, tgt: p.alive ? this.targetFor(p) : null, floors: this.nFloors,
      scrap: p.scrap, ammo: p.ammo, bandage: p.bandage, medkit: p.medkit, mandarin: p.mandarin,
      weapons: p.effWeapons(), cur: p.curWeapon(), o: p.outfit, h: p.hat, set,
      ability: set === 'santa' ? r1(p.abilityCd) : set === 'reindeer' ? (p.pet ? 0 : r1(Math.max(0, p.petRespawnAt - this.time))) : -1,
      abilityMax: set === 'santa' ? SANTA_GIFT_CD : set === 'reindeer' ? PET_RESPAWN : 0,
      base: { has: !!myBase, hp: myBase ? Math.max(0, myBase.hp) : 0, mhp: myBase?.mhp ?? 0, lvl: myBase?.lvl ?? 0, floor: p.floor, x: myBase?.x ?? 0, loc: myBase?.lk ?? '' },
      alarm: r1(p.alarm), search: r1(p.searchT), searchMax: p.searchMax, heals: r1(p.healT), kills: p.kills, floor: p.floor,
      inv: { ...p.inv }, st: [...p.st].map(([k, v]) => [k, r1(v > 999 ? 99 : v)] as [string, number]), spd: p.spd, vis: Number.isFinite(this.visOf(p)) ? this.visOf(p) : 0,
    };
    const fx = this.events.filter((e) => e.loc === vl || e.loc === '*').map(({ loc, ...e }) => { void loc; return e; });
    const status: [number, number][] = [...this.players.values()].map((o) => [o.id, o.eliminated ? 0 : o.alive ? (this.baseOf(o) ? 1 : 2) : 3]);
    return {
      t: 's', tick: this.tick, ack: p.lastSeq, you, view: { loc: vl, x: r1(view.x), spec: view === p ? null : view.id },
      players, pets, items, bullets, bases, furn, traps, nades, rooms, theme, ev: this.sched.cur ? { k: this.sched.cur.k, st: this.sched.cur.st, left: Math.ceil(this.sched.cur.left) } : null, elev: this.elev.view(), status,
      prep: Math.ceil(this.prepLeft), clock: Math.floor(this.time), fx,
    };
  }
}

