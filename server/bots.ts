import { MAX_FORT, CORRIDOR_W, DOOR_XS, ROOMS_PER_FLOOR, ROOM_DOOR_X, SHAFT_W } from '../shared/constants.ts';
import type { Act } from '../shared/protocol.ts';
import type { Match, P } from './match.ts';
import { locKey } from './match.ts';

export interface BotMind {
  mode: 'loot' | 'hunt'; target: number; modeLeft: number; room: number; cool: number; pressed: boolean; wanderDir: 1 | -1; stuck: number; lastX: number; skip: Map<number, number>; tries: Map<number, number>;
}
export const newMind = (): BotMind => ({ mode: 'loot', target: 0, modeLeft: 25, room: 0, cool: 0, pressed: false, wanderDir: 1, stuck: 0, lastX: 0, skip: new Map(), tries: new Map() });

interface Out { l: boolean; r: boolean; s: boolean; a: boolean; j: boolean; acts: Act[] }

/** A simple opponent: builds a base, loots its floor, rides the elevator to hunt, fights what it sees and heals when hurt. */
export function botThink(m: Match, p: P, tickNo: number): Out {
  const o: Out = { l: false, r: false, s: false, a: false, j: false, acts: [] };
  const b = p.bot!;
  if (!p.alive || p.eliminated) return o;
  b.cool = Math.max(0, b.cool - 1);
  b.modeLeft -= 1 / 30;
  const lk = locKey(p.loc);
  const fight = m.fightOn;
  const go = (tx: number, tol = 5): boolean => {
    if (tx < p.x - tol) o.l = true; else if (tx > p.x + tol) o.r = true; else return true;
    return false;
  };
  const act = (a: Act, cd = 12): void => { if (b.cool === 0) { o.acts.push(a); b.cool = cd; } };

  // never freeze: a bot that has not moved for a while turns around
  if (Math.abs(p.x - b.lastX) < 0.2 && (o.l || o.r)) b.stuck++; else b.stuck = 0;
  b.lastX = p.x;

  // 1. fight
  let foe: P | null = null; let fd = 150;
  for (const t of m.players.values()) {
    if (t === p || !t.alive || locKey(t.loc) !== lk || (p.team >= 0 && t.team === p.team)) continue;
    const d = Math.abs(t.x - p.x);
    if (d < fd) { fd = d; foe = t; }
  }
  if (foe && fight) {
    const dir = foe.x >= p.x ? 1 : -1;
    const gun = p.weapons.has('shotgun') && p.ammo >= 2 && fd < 110 ? 'shotgun' : p.weapons.has('pistol') && p.ammo > 0 ? 'pistol' : p.weapons.has('sledge') ? 'sledge' : p.weapons.has('crowbar') ? 'crowbar' : p.weapons.has('poker') ? 'poker' : p.weapons.has('pan') ? 'pan' : 'fist';
    p.cur = gun;
    const ranged = gun === 'pistol' || gun === 'shotgun';
    const keep = ranged ? 60 : 14;
    if (fd > keep) { if (dir > 0) o.r = true; else o.l = true; } else if (ranged && fd < 35) { if (dir > 0) o.l = true; else o.r = true; }
    if (p.face !== dir && fd <= keep) { if (dir > 0) o.r = true; else o.l = true; }
    o.a = (ranged && p.face === dir) || (!ranged && fd < 24 && p.face === dir);
    if (!ranged && fd < 24 && p.face !== dir) { if (dir > 0) o.r = true; else o.l = true; }
    if (p.hp < 45) { if (p.medkit > 0 || p.bandage > 0 || p.mandarin > 0) act('h', 40); else act('u', 40); }
    if (p.has('petard') > 0 && fd > 30 && fd < 110 && p.face === dir) act('g', 50);
    if (p.has('flashbang') > 0 && fd < 70) act('g', 50);
    return o;
  }
  if (p.hp < 60 && (p.bandage > 0 || p.medkit > 0)) act('h', 60);
  if (p.st.has('bleed') || p.st.has('stun') || p.st.has('blind')) act('u', 30);
  if (p.hp < 90 && p.has('olivier') > 0) act('u', 90);
  if (p.set === 'santa') act('q', 60);
  if (p.set === 'reindeer') act('q', 60);

  // 2. pick up what lies close
  if (p.loc.t !== 'e') {
    let best: { x: number; id: number } | null = null; let bd = 70;
    for (const it of m.items) {
      if (it.loc !== lk || it.z > 6 || it.k === 'airdrop' && false) continue;
      if (it.noPickBy === p.id && it.noPick > m.time) continue;
      if ((b.skip.get(it.id) ?? 0) > m.time) continue;
      const d = Math.abs(it.x - p.x);
      if (d < bd) { bd = d; best = it; }
    }
    if (best) {
      if (go(best.x, 3)) {
        if (b.cool === 0) { if (b.tries.size > 40) b.tries.clear();
 const n = (b.tries.get(best.id) ?? 0) + 1; b.tries.set(best.id, n); if (n > 3) { b.skip.set(best.id, m.time + 90); b.tries.delete(best.id); } }
        act('e', 8);
      } else { o.s = p.stam > 40 && !p.exh; return o; }
      return o;
    }
  }

  const base = m.baseOf(p);
  // raid: hit an enemy base on this spot
  if (fight && p.loc.t !== 'e' && b.mode === 'hunt') {
    for (const eb of m.bases.values()) {
      if (eb.lk !== lk || eb === base || (p.team >= 0 && m.players.get(eb.owner)?.team === p.team)) continue;
      p.cur = p.weapons.has('sledge') ? 'sledge' : p.weapons.has('crowbar') ? 'crowbar' : p.set === 'ginger' ? 'cane' : 'fist';
      if (go(eb.x + (p.x >= eb.x ? 12 : -12), 4)) { o.a = true; if (p.face !== (eb.x >= p.x ? 1 : -1)) { if (eb.x >= p.x) o.r = true; else o.l = true; } }
      return o;
    }
  }
  // 3. base: place, then fortify
  if (!base && !m.players.get(p.id)!.eliminated && m.canPlaceBase(p)) { act('b', 20); }
  if (!base && p.place === 0 && p.loc.t === 'c' && p.loc.f === p.floor) {
    const tx = 360 + (p.id % 6) * 90;
    if (!go(tx, 6)) return o;
    act('b', 20); return o;
  }
  if (base && p.scrap > 0 && base.lk === lk && base.lvl < MAX_FORT) { if (go(base.x + 20, 25)) act('b', 15); return o; }

  // 4. modes
  if (b.modeLeft <= 0) {
    b.mode = b.mode === 'loot' ? 'hunt' : 'loot';
    b.modeLeft = b.mode === 'loot' ? 20 + (p.id % 4) * 6 : 25 + (p.id % 3) * 10;
    if (b.mode === 'hunt') {
      const raids = [...m.bases.values()].filter((q) => q.owner !== p.id && !(p.team >= 0 && m.players.get(q.owner)?.team === p.team));
      const v = raids.length ? raids[(tickNo + p.id) % raids.length] : null;
      b.target = v ? v.loc.f : 1 + ((tickNo + p.id) % (m.nFloors - 1)); b.pressed = false;
    }
    if (b.mode === 'loot') b.target = p.floor;
  }
  if (!fight && b.mode === 'hunt') b.mode = 'loot';
  const wantFloor = b.mode === 'hunt' ? (b.target || p.floor) : p.floor;

  // elevator
  if (p.loc.t === 'e') {
    const e = m.elev;
    if (e.doorsOpen && e.floor === wantFloor) { act('f', 10); return o; }
    if (!b.pressed || !e.targets.has(wantFloor)) { if (!e.targets.has(wantFloor) && !(e.doorsOpen && e.floor === wantFloor)) { act(String(wantFloor) as Act, 10); b.pressed = true; } }
    if (e.doorsOpen && e.floor !== wantFloor && e.timer < 0.6 && b.stuck > 100) act('f', 10);
    return o;
  }
  if (p.loc.t === 'c' && p.loc.f !== wantFloor) {
    if (!go(SHAFT_W - 22, 4)) { o.s = p.stam > 50; return o; }
    act('f', 20); return o;
  }
  if (p.loc.t === 'c') {
    if (b.mode === 'hunt') { // roam the corridor, bounce at the ends
      if (p.x < SHAFT_W + 70) b.wanderDir = 1; else if (p.x > CORRIDOR_W - 40) b.wanderDir = -1;
      if (b.stuck > 20) { b.wanderDir = (b.wanderDir * -1) as 1 | -1; b.stuck = 0; }
      if (b.wanderDir > 0) o.r = true; else o.l = true;
      return o;
    }
    // loot: next room of the own floor
    const dx = DOOR_XS[b.room % ROOMS_PER_FLOOR];
    const r = m.rooms.get(`r${p.loc.f}-${b.room % ROOMS_PER_FLOOR}`);
    if (r?.locked && p.has('key') < 1 && !p.weapons.has('crowbar')) { b.room++; return o; }
    if (!go(dx, 4)) { return o; }
    act('f', 25);
    return o;
  }
  // inside a room: search the nearest ready furniture, then leave
  const list = m.furn.get(lk) ?? [];
  const f = list.filter((q) => !q.busy && m.time >= q.readyAt).sort((a, c) => Math.abs(a.x - p.x) - Math.abs(c.x - p.x))[0];
  if (f && b.modeLeft > 0 && b.mode === 'loot') {
    if (go(f.x, 3)) { if (p.searchT <= 0) act('f', 20); } else o.s = false;
    return o;
  }
  if (go(ROOM_DOOR_X, 4)) { act('f', 20); if (b.cool > 0 && p.loc.t === 'r') b.room++; }
  return o;
}
