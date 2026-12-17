import type { Mode, SetId, WeaponId } from './constants.ts';

// ---------- client -> server ----------
/** e pick up, f use (doors, elevator, search), w/s call the elevator up/down, b place or fortify the base, q set ability, h heal, u use medicine/buff, g throw, t place trap, r cycle weapon, z/x/c/v weapon slots, 1-9 floor */
export type Act = 'e' | 'w' | 's' | 'b' | 'q' | 'f' | 'h' | 'u' | 'g' | 't' | 'r' | 'z' | 'x' | 'c' | 'v' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
export type ClientMsg =
  | { t: 'join'; name: string }
  | { t: 'color'; color: number }
  | { t: 'ready'; v: boolean }
  | { t: 'start' }
  | { t: 'mode'; mode: Mode }
  | { t: 'bots'; n: number }
  | { t: 'chat'; text: string }
  | { t: 'in'; seq: number; l: boolean; r: boolean; s: boolean; a: boolean; j: boolean; acts: Act[] };

// ---------- server -> client ----------
export interface LobbyPlayer { id: number; name: string; color: number; ready: boolean; state: 'lobby' | 'match' }
export interface RosterEntry { id: number; name: string; color: number; floor: number; team: number } // team -1 = everyone for themselves
export interface ResultEntry { id: number; name: string; color: number; place: number; kills: number; bases: number; team: number }

export type ServerMsg =
  | { t: 'welcome'; id: number }
  | { t: 'lobby'; players: LobbyPlayer[]; hostId: number; inMatch: boolean; countdown: number | null; mode: Mode; bots: number }
  | { t: 'chat'; from: string; color: number; text: string }
  | { t: 'start'; roster: RosterEntry[]; you: number }
  | { t: 'end'; winner: number | null; team: number; results: ResultEntry[] }
  | { t: 'err'; msg: string }
  | Snapshot;

export interface ElevState {
  pos: number; // fractional floor, 1..9
  state: 'idle' | 'open' | 'closing' | 'moving';
  dir: -1 | 0 | 1;
  hold: boolean; // stopped by an event (blackout or stuck)
  timer: number; // seconds left of open doors
  targets: number[]; // floors pressed inside the car
  calls: number[]; // floors with a pending call
}

export interface PlayerView {
  id: number; x: number; z: number; f: 1 | -1; hp: number;
  o: SetId | null; h: SetId | null; w: WeaponId; st: string[]; stun: boolean; heal: boolean; search: boolean;
}
export interface ItemView { id: number; k: string; x: number; z: number }
export interface BulletView { id: number; x: number; z: number; d: 1 | -1; k: WeaponId }
export interface BaseView { o: number; x: number; hp: number; mhp: number; lvl: number }
/** What the next E / Space would act on, so the client can outline it. x is the centre, w/h the size. */
export interface Target { k: 'item' | 'furn' | 'base' | 'door' | 'shaft'; x: number; w: number; h: number; z?: number; v?: string }
export interface FurnView { x: number; t: string; ready: boolean }
export interface TrapView { id: number; k: string; x: number; own: boolean }
export interface NadeView { id: number; k: string; x: number }
export interface RoomView { th: string; lk: boolean }
export interface EventView { k: string; st: 'warn' | 'on'; left: number }
export interface PetView { id: number; x: number; z: number; f: 1 | -1; hp: number }

/** One-shot effect, delivered once to clients that see its location. */
export interface FxEvent {
  k: 'swing' | 'shot' | 'empty' | 'hit' | 'metal' | 'core' | 'plateBreak' | 'death' | 'pickup' | 'door' | 'search' |
    'searchDone' | 'heal' | 'gift' | 'summon' | 'place' | 'plate' | 'ding' | 'btn' | 'coreDestroyed' |
    'elevOpen' | 'elevClose' | 'elevArrive' | 'ability' | 'bite' | 'boom' | 'trap' | 'locked' | 'unlock' | 'parry' | 'use' | 'throw' | 'chime';
  x: number; z: number;
  id?: number; // actor
  n?: number; // damage / amount
  w?: WeaponId;
  f?: 1 | -1;
  v?: string;
}

export interface YouState {
  alive: boolean; eliminated: boolean; respawn: number; hp: number; mhp: number;
  loc: string; x: number; z: number; vz: number; kb: number; lock: number; f: 1 | -1;
  armor: number; armorMax: number; canPlace: boolean; canFort: boolean; stam: number; exh: boolean; rd: number; tgt: Target | null; floors: number;
  scrap: number; ammo: number; bandage: number; medkit: number; mandarin: number;
  weapons: WeaponId[]; cur: WeaponId; o: SetId | null; h: SetId | null; set: SetId | null;
  ability: number; abilityMax: number; // cooldown left / max, -1 if no ability
  base: { has: boolean; hp: number; mhp: number; lvl: number; floor: number; x: number; loc: string };
  alarm: number; search: number; searchMax: number; heals: number;
  kills: number; floor: number;
  inv: Record<string, number>; st: [string, number][]; spd: number; vis: number;
}

export interface Snapshot {
  t: 's';
  tick: number;
  ack: number;
  you: YouState;
  view: { loc: string; x: number; spec: number | null };
  players: PlayerView[];
  pets: PetView[];
  items: ItemView[];
  bullets: BulletView[];
  bases: BaseView[];
  furn: FurnView[];
  traps: TrapView[];
  nades: NadeView[];
  rooms: RoomView[]; // rooms of the viewed corridor (themes and locks)
  theme: string; // theme of the viewed room
  ev: EventView | null;
  elev: ElevState;
  status: [number, number][]; // [playerId, 0 out | 1 alive+base | 2 alive no base | 3 dead respawning]
  prep: number; // seconds of preparation left
  clock: number; // match seconds
  fx: FxEvent[];
}
