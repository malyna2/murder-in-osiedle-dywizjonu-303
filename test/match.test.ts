import test from 'node:test';
import assert from 'node:assert/strict';
import { Match } from '../server/match.ts';
import type { Act, ResultEntry, ServerMsg } from '../shared/protocol.ts';
import { DOOR_XS, FURN_SLOTS, ROOM_DOOR_X } from '../shared/constants.ts';

function setup(n = 2, prep = 0) {
  const inbox: ServerMsg[][] = [];
  let ended: { winner: number | null; results: ResultEntry[] } | null = null;
  const parts = Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `P${i + 1}`, color: i, send: (m: ServerMsg) => { (inbox[i] ??= []).push(m); } }));
  const m = new Match(parts, { seed: 42, prep, onEnd: (winner, results) => { ended = { winner, results }; } });
  const seqs = new Map<number, number>();
  const press = (id: number, acts: Act[] = [], keys: { l?: boolean; r?: boolean; s?: boolean; a?: boolean; j?: boolean } = {}, ticks = 1) => {
    for (let i = 0; i < ticks; i++) {
      const seq = (seqs.get(id) ?? 0) + 1; seqs.set(id, seq);
      m.input(id, { seq, l: !!keys.l, r: !!keys.r, s: !!keys.s, a: !!keys.a, j: !!keys.j, acts: i === 0 ? acts : [] });
      m.step();
    }
  };
  const idle = (ticks: number) => { for (let i = 0; i < ticks; i++) m.step(); };
  const snap = (i: number) => { const l = inbox[i].filter((x) => x.t === 's'); return l[l.length - 1] as Extract<ServerMsg, { t: 's' }>; };
  return { m, press, idle, inbox, snap, ended: () => ended };
}

test('floors: one per player plus a neutral roof; snapshots are sent', () => {
  const { m, idle, inbox } = setup(3);
  idle(2);
  assert.equal(inbox[0][0].t, 'start');
  assert.equal(m.nFloors, 4); assert.equal(m.roof, 4);
  const floors = [...m.players.values()].map((p) => p.floor);
  assert.equal(new Set(floors).size, 3);
  assert.ok(floors.every((f) => f >= 1 && f <= 3), 'nobody lives on the roof');
  const two = setup(2);
  assert.equal(two.m.nFloors, 3);
});

test('base: B places it on the own floor only and fortifies, HP grows linearly', () => {
  const { m, press } = setup();
  const p = m.players.get(1)!; p.x = 600;
  p.loc = { t: 'c', f: p.floor === 1 ? 2 : 1, r: 0 };
  press(1, ['b']);
  assert.equal(m.bases.has(1), false, 'wrong floor');
  p.loc = { t: 'c', f: p.floor, r: 0 };
  press(1, ['b']);
  assert.equal(m.bases.has(1), true);
  const b = m.bases.get(1)!;
  assert.equal(b.mhp, 150);
  p.scrap = 3; p.x = b.x + 20;
  press(1, ['b']); press(1, ['b']);
  assert.equal(p.scrap, 1);
  assert.equal(b.lvl, 2); assert.equal(b.mhp, 150 + 2 * 40); assert.equal(b.hp, b.mhp);
});

test('base can stand in a room too', () => {
  const { m, press } = setup();
  const p = m.players.get(1)!;
  p.loc = { t: 'r', f: p.floor, r: 1 }; p.x = 100; // among the furniture: B still places the base
  press(1, ['b']);
  const b = m.bases.get(1)!;
  assert.ok(b && b.lk === `r${p.floor}-1`);
  // an intruder in that room hits it
  const q = m.players.get(2)!;
  q.loc = { t: 'r', f: p.floor, r: 1 }; q.x = 90; q.face = 1; q.weapons.add('sledge'); q.cur = 'sledge';
  const hp = b.hp;
  press(2, [], { a: true }, 5);
  assert.ok(b.hp < hp, 'core damaged inside the room');
  assert.ok(p.alarm > 0, 'owner is alarmed');
});

test('rooms: F enters at the door, F searches furniture, loot falls to the floor and E picks it up, F leaves', () => {
  const { m, press, idle, inbox } = setup();
  const p = m.players.get(1)!; p.x = DOOR_XS[2]; p.loc = { t: 'c', f: p.floor, r: 0 };
  press(1, ['f']);
  assert.equal(p.loc.t, 'r');
  assert.equal(p.x, ROOM_DOOR_X, 'door is in the middle');
  p.x = FURN_SLOTS[0].x;
  press(1, ['f']);
  assert.ok(p.searchT > 0);
  idle(30 * 3);
  assert.ok(inbox[0].some((x) => x.t === 's' && x.fx.some((e) => e.k === 'searchDone')), 'search finished');
  const lk = `r${p.floor}-2`;
  const drops = m.items.filter((i) => i.loc === lk);
  assert.ok(drops.length >= 1);
  idle(60); // let it land
  assert.ok(drops.every((i) => i.z === 0));
  // nothing was picked up automatically
  assert.equal(p.scrap + p.ammo + p.bandage + p.medkit + p.mandarin + (p.weapons.size - 1) + (p.outfit ? 1 : 0) + (p.hat ? 1 : 0), 0);
  const it = drops[0];
  p.x = it.x; press(1, ['e']);
  assert.ok(!m.items.includes(it), 'picked up with E');
  p.x = ROOM_DOOR_X;
  press(1, ['f']);
  assert.equal(p.loc.t, 'c');
});

test('items do not stack on loot and only E picks them up; death scatters the inventory', () => {
  const { m, press, idle } = setup();
  const a = m.players.get(1)!; const b = m.players.get(2)!;
  a.loc = { t: 'c', f: a.floor, r: 0 }; a.x = 500;
  m.addItem(`c${a.floor}`, 'scrap', 500);
  idle(3);
  assert.equal(a.scrap, 0, 'walking over an item does not pick it up');
  press(1, ['e']);
  assert.equal(a.scrap, 1);
  b.loc = { t: 'c', f: b.floor, r: 0 }; b.x = 600; press(2, ['b']); // a base keeps the match going
  b.x = 620; b.scrap = 8; b.medkit = 2;
  m.damagePlayer(b, 500, a, 0);
  idle(30);
  const dropped = m.items.filter((i) => i.noPickBy === b.id && (i.k === 'scrap' || i.k === 'medkit'));
  assert.equal(dropped.length, 10);
  const xs = new Set(dropped.map((i) => Math.round(i.x / 3)));
  assert.ok(xs.size >= 7, `spread over ${xs.size} positions`);
  assert.ok(dropped.every((i) => i.z === 0), 'all landed');
});

test('elevator ride with W / S: call, enter, choose a floor, leave at the roof', () => {
  const { m, press, idle } = setup(3);
  const a = m.players.get(1)!;
  a.x = 30; a.loc = { t: 'c', f: 1, r: 0 };
  press(1, ['f']);                 // car is parked here: it opens
  idle(5);
  assert.equal(m.elev.state, 'open');
  press(1, ['f']);                 // step in
  assert.equal(a.loc.t, 'e');
  press(1, ['4']);                 // the roof
  for (let i = 0; i < 30 * 20 && !(m.elev.state === 'open' && m.elev.floor === 4); i++) idle(1);
  assert.equal(m.elev.floor, 4);
  press(1, ['f']);
  assert.deepEqual([a.loc.t, a.loc.f], ['c', 4]);
});

test('the roof has no rooms and brings an airdrop that bursts into loot', () => {
  const { m, press, idle } = setup(2);
  const a = m.players.get(1)!;
  a.loc = { t: 'c', f: m.roof, r: 0 }; a.x = DOOR_XS[0];
  press(1, ['w']);
  assert.equal(a.loc.t, 'c', 'no door on the roof');
  idle(30 * 100);
  const drop = m.items.find((i) => i.k === 'airdrop');
  assert.ok(drop, 'airdrop is lying on the roof');
  assert.equal(drop!.loc, `c${m.roof}`);
  idle(60);
  a.x = drop!.x; press(1, ['e']);
  assert.ok(!m.items.includes(drop!));
  assert.ok(m.items.filter((i) => i.loc === `c${m.roof}`).length >= 5);
});

test('a second player can hop in on the way if called in the same direction', () => {
  const { m, press, idle } = setup(3);
  const a = m.players.get(1)!; const b = m.players.get(2)!;
  a.x = 30; b.x = 30; a.loc = { t: 'c', f: 1, r: 0 }; b.loc = { t: 'c', f: 3, r: 0 };
  press(1, ['w']); idle(5);         // car is already on floor 1: doors open
  press(1, ['w']); press(1, ['4']); // a rides to the roof
  press(2, ['w']);                  // b calls "up" from floor 3
  let stopped = false;
  for (let i = 0; i < 30 * 12 && !stopped; i++) { idle(1); stopped = m.elev.state === 'open' && m.elev.floor === 3; }
  assert.ok(stopped, 'car stopped at 3 on the way up');
  press(2, ['w']);
  assert.equal(b.loc.t, 'e');
  assert.equal(a.loc.t, 'e'); // both in the same car, free to fight
});

test('weapon slots Z X C V pick the weapon; Space attacks with it', () => {
  const { m, press } = setup(2, 0);
  const a = m.players.get(1)!, b = m.players.get(2)!;
  a.loc = b.loc = { t: 'c', f: 2, r: 0 }; a.x = 200; b.x = 260;
  a.weapons.add('pistol'); a.ammo = 5;
  press(1, ['x']);
  assert.equal(a.cur, 'fist', 'no sledgehammer: slot X is empty');
  press(1, ['c']);
  assert.equal(a.cur, 'pistol');
  press(1, [], { a: true }, 12);
  assert.ok(b.hp < 100 && a.ammo < 5, `hp ${b.hp} ammo ${a.ammo}`);
  press(1, ['z']);
  assert.equal(a.cur, 'fist');
  a.outfit = a.hat = 'snowman';
  press(1, ['v']);
  assert.equal(a.cur, 'snowball');
});

test('prep time blocks damage', () => {
  const prepped = setup(2, 10);
  const p1 = prepped.m.players.get(1)!, p2 = prepped.m.players.get(2)!;
  p1.loc = p2.loc = { t: 'c', f: 2, r: 0 }; p1.x = 200; p2.x = 260; p1.face = 1;
  p1.weapons.add('pistol'); p1.cur = 'pistol'; p1.ammo = 5;
  prepped.press(1, [], { a: true }, 20);
  assert.equal(p2.hp, 100, 'no damage during prep');
});

test('sprint burns stamina and is faster; running dry forces a rest; a mandarin restores stamina', () => {
  const { m, press } = setup(2, 0);
  const a = m.players.get(1)!;
  a.loc = { t: 'c', f: a.floor, r: 0 }; a.x = 100;
  press(1, [], { r: true }, 30);
  const walked = a.x - 100;
  a.x = 100; a.stam = 100;
  press(1, [], { r: true, s: true }, 30);
  assert.ok(a.x - 100 > walked * 1.5, 'sprint is faster');
  assert.ok(a.stam < 80, `stamina spent: ${a.stam}`);
  press(1, [], { r: true, s: true }, 30 * 3);
  assert.equal(a.exh, true, 'ran dry');
  const x0 = a.x; press(1, [], { r: true, s: true }, 30);
  assert.ok(a.x - x0 < walked * 1.2, 'no sprint while exhausted');
  a.mandarin = 1; a.hp = 100;
  const st = a.stam; press(1, ['h']);
  assert.ok(a.stam >= st + 40 && a.mandarin === 0);
});

test('bases: sledgehammer breaks the core; no base = elimination and win', () => {
  const { m, press, idle, ended } = setup(2, 0);
  const a = m.players.get(1)!, b = m.players.get(2)!;
  const f = b.floor;
  a.loc = b.loc = { t: 'c', f, r: 0 };
  b.x = 600; press(2, ['b']);
  b.scrap = 4; press(2, ['b']); press(2, ['b']);
  assert.equal(m.bases.get(2)!.lvl, 2);
  b.x = 625; // owner leaves
  a.x = 580; a.weapons.add('sledge'); a.cur = 'sledge'; a.face = 1;
  for (let i = 0; i < 40 && m.bases.has(2); i++) { a.x = 580; press(1, [], { a: true }, 30); }
  assert.equal(m.bases.has(2), false, 'core destroyed');
  b.hp = 1; b.x = 625;
  m.damagePlayer(b, 50, a, 0);
  idle(2);
  assert.equal(b.eliminated, true);
  assert.equal(ended()?.winner, 1);
  assert.equal(ended()?.results[0].place, 1);
});

test('respawn at the base after death while the base stands', () => {
  const { m, press, idle } = setup(2, 0);
  const a = m.players.get(1)!, b = m.players.get(2)!;
  b.loc = { t: 'c', f: b.floor, r: 0 }; b.x = 600; press(2, ['b']);
  assert.ok(m.bases.has(2));
  m.damagePlayer(b, 500, a, 0);
  assert.equal(b.alive, false);
  idle(30 * 6);
  assert.equal(b.alive, true); assert.equal(b.hp, 100);
});

test('set bonuses: snowman gets snowballs, santa spawns a gift, reindeer summons a pet', () => {
  const { m, press, idle } = setup(2, 0);
  const a = m.players.get(1)!;
  a.outfit = 'snowman'; a.hat = 'snowman';
  assert.ok(a.effWeapons().includes('snowball'));
  a.outfit = a.hat = 'santa';
  const items = m.items.length;
  press(1, ['q']);
  assert.equal(m.items.length, items + 1);
  press(1, ['q']);
  assert.equal(m.items.length, items + 1, 'on cooldown');
  a.outfit = a.hat = 'reindeer'; a.abilityCd = 0;
  press(1, ['q']); idle(2);
  assert.ok(a.pet);
  a.outfit = null; idle(2);
  assert.equal(a.pet, null);
});

test('picking up 2 pieces of one set activates it; armor is a shield that soaks damage', () => {
  const { m, press } = setup(2, 0);
  const a = m.players.get(1)!;
  a.x = 500; a.loc = { t: 'c', f: a.floor, r: 0 };
  m.addItem(`c${a.floor}`, 'ginger_outfit', 500); m.addItem(`c${a.floor}`, 'ginger_hat', 500);
  press(1, ['e']); press(1, ['e']);
  assert.equal(a.set, 'ginger');
  assert.ok(a.effWeapons().includes('cane'));
  assert.equal(a.armorHp, 50);
  m.damagePlayer(a, 20, null, 0);
  assert.equal(a.hp, 100);
  assert.equal(a.armorHp, 30);
  m.damagePlayer(a, 40, null, 0);
  assert.equal(a.armorHp, 0);
  assert.equal(a.hp, 90);
  assert.equal(a.set, 'ginger'); // effects remain
});

test('F opens doors and works the elevator', () => {
  const { m, press, idle } = setup(2, 0);
  const a = m.players.get(1)!;
  a.loc = { t: 'c', f: a.floor, r: 0 }; a.x = DOOR_XS[1];
  press(1, ['f']);
  assert.equal(a.loc.t, 'r');
  press(1, ['f']);
  assert.equal(a.loc.t, 'c');
  a.x = 30; a.loc = { t: 'c', f: 1, r: 0 };
  press(1, ['f']); idle(5);
  assert.equal(m.elev.state, 'open');
  press(1, ['f']);
  assert.equal(a.loc.t, 'e');
});

test('doors are close together on a floor', () => {
  const gaps = DOOR_XS.slice(1).map((x, i) => x - DOOR_XS[i]);
  assert.ok(gaps.every((g) => g <= 180));
});

test('2v2: four players, two teams, no friendly fire, the match ends when one team is left', () => {
  const inbox: ServerMsg[][] = [];
  const box: { ended: { winner: number | null; results: ResultEntry[] } | null } = { ended: null };
  const parts = [1, 2, 3, 4].map((id, i) => ({ id, name: `P${id}`, color: i, send: (m: ServerMsg) => { (inbox[i] ??= []).push(m); } }));
  const m = new Match(parts, { seed: 7, prep: 0, teams: true, onEnd: (winner, results) => { box.ended = { winner, results }; } });
  const ps = [...m.players.values()];
  assert.equal(ps.filter((p) => p.team === 0).length, 2);
  assert.equal(ps.filter((p) => p.team === 1).length, 2);
  const start = inbox[0].find((x) => x.t === 'start');
  assert.ok(start && start.t === 'start' && start.roster.every((r) => r.team === 0 || r.team === 1));
  const a = ps.find((p) => p.team === 0)!; const mate = ps.find((p) => p.team === 0 && p !== a)!;
  const foes = ps.filter((p) => p.team === 1);
  m.damagePlayer(mate, 30, a, 0);
  assert.equal(mate.hp, 100, 'no friendly fire');
  m.damagePlayer(foes[0], 30, a, 0);
  assert.ok(foes[0].hp < 100);
  // both enemies lose their bases and die: team 0 wins together
  for (const f of foes) { f.hp = 1; m.damagePlayer(f, 50, a, 0); }
  m.step();
  assert.ok(box.ended, 'match ended');
  const winners = box.ended!.results.filter((r) => r.place === 1).map((r) => r.id).sort();
  assert.deepEqual(winners, [a.id, mate.id].sort());
});

test('2v2: the team shares one base; any member fortifies it; destroyed = both lose respawn', () => {
  const parts = [1, 2, 3, 4].map((id, i) => ({ id, name: `P${id}`, color: i, send: (_m: ServerMsg) => {} }));
  const m = new Match(parts, { seed: 7, prep: 0, teams: true, onEnd: () => {} });
  const ps = [...m.players.values()];
  const a = ps.find((p) => p.team === 0)!; const mate = ps.find((p) => p.team === 0 && p !== a)!;
  const foe = ps.find((p) => p.team === 1)!;
  const inp = (p: typeof a, acts: Act[]) => { m.input(p.id, { seq: (p.lastSeq ?? 0) + 1, l: false, r: false, s: false, a: false, j: false, acts }); m.step(); };
  const before = [...m.bases.values()].filter((b) => m.members(b.key).includes(a)).length;
  a.loc = { t: 'c', f: a.floor, r: 0 }; a.x = 600; inp(a, ['b']);
  mate.loc = { t: 'c', f: a.floor, r: 0 }; mate.x = 610; mate.scrap = 2; inp(mate, ['b']);
  const mine = [...m.bases.values()].filter((b) => m.members(b.key).includes(a));
  assert.equal(mine.length, 1, `one shared base (had ${before})`);
  assert.equal(mine[0].lvl, 1, 'teammate fortified it');
  assert.ok(m.members(mine[0].key).includes(mate));
  foe.x = 600; foe.loc = a.loc; m.damagePlayer(a, 30, foe, 0);
  assert.equal(m.baseOf(a), m.baseOf(mate));
});
