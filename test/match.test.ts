import test from 'node:test';
import assert from 'node:assert/strict';
import { Match } from '../server/match.ts';
import type { ResultEntry, ServerMsg } from '../shared/protocol.ts';
import { DOOR_XS, PLATE_HP } from '../shared/constants.ts';
import type { Act } from '../shared/protocol.ts';

function setup(n = 2, prep = 0) {
  const inbox: ServerMsg[][] = [];
  let ended: { winner: number | null; results: ResultEntry[] } | null = null;
  const parts = Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `P${i + 1}`, color: i, send: (m: ServerMsg) => { (inbox[i] ??= []).push(m); } }));
  const m = new Match(parts, { seed: 42, prep, onEnd: (winner, results) => { ended = { winner, results }; } });
  const seqs = new Map<number, number>();
  const press = (id: number, acts: Act[] = [], keys: { l?: boolean; r?: boolean; j?: boolean; a?: boolean } = {}, ticks = 1) => {
    for (let i = 0; i < ticks; i++) {
      const seq = (seqs.get(id) ?? 0) + 1; seqs.set(id, seq);
      m.input(id, { seq, l: !!keys.l, r: !!keys.r, j: !!keys.j, a: !!keys.a, acts: i === 0 ? acts : [] });
      m.step();
    }
  };
  const idle = (ticks: number) => { for (let i = 0; i < ticks; i++) m.step(); };
  return { m, press, idle, inbox, ended: () => ended };
}

test('match sends start roster and per-player snapshots', () => {
  const { m, idle, inbox } = setup(3);
  idle(2);
  assert.equal(inbox[0][0].t, 'start');
  const snap = inbox[0].find((x) => x.t === 's');
  assert.ok(snap && snap.t === 's' && snap.you.loc.startsWith('c'));
  const floors = [...m.players.values()].map((p) => p.floor);
  assert.equal(new Set(floors).size, 3);
});

test('E places the base on the own floor only; fortify uses scrap', () => {
  const { m, press } = setup();
  const p = m.players.get(1)!; p.x = 600;
  p.loc = { t: 'c', f: p.floor === 1 ? 2 : 1, r: 0 };
  press(1, ['e']);
  assert.equal(m.bases.has(1), false, 'wrong floor');
  p.loc = { t: 'c', f: p.floor, r: 0 };
  press(1, ['e']);
  assert.equal(m.bases.has(1), true);
  p.scrap = 3; p.x = 560;
  press(1, ['f']); press(1, ['f']);
  assert.equal(p.scrap, 1);
  assert.equal(m.bases.get(1)!.L.length, 2);
});

test('rooms: enter with E, search furniture for loot, leave with E', () => {
  const { m, press, idle, inbox } = setup();
  const p = m.players.get(1)!; p.x = DOOR_XS[2];
  press(1, ['e']);
  assert.equal(p.loc.t, 'r');
  p.x = 120; // wardrobe
  press(1, ['e']);
  assert.ok(p.searchT > 0);
  idle(30 * 3);
  assert.ok(inbox[0].some((x) => x.t === 's' && x.fx.some((e) => e.k === 'searchDone')), 'search finished');
  p.x = 20;
  press(1, ['e']);
  assert.equal(p.loc.t, 'c');
});

test('elevator ride: call, enter, choose floor, doors close behind you', () => {
  const { m, press, idle } = setup(2);
  const a = m.players.get(1)!; const b = m.players.get(2)!;
  a.x = 30; b.x = 30; a.floor = 3; b.floor = 6; a.loc = { t: 'c', f: 3, r: 0 }; b.loc = { t: 'c', f: 6, r: 0 };
  press(1, ['e']);               // call from floor 3
  idle(30 * 4);
  assert.equal(m.elev.floor, 3); assert.equal(m.elev.state, 'open');
  press(1, ['e']);               // enter
  assert.equal(a.loc.t, 'e');
  press(1, ['7']);
  idle(30 * 3.5); // travel 2.5 s, doors open for 3 s
  assert.equal(m.elev.floor, 7);
  press(1, ['e']);
  assert.deepEqual([a.loc.t, a.loc.f], ['c', 7]);
  assert.equal(b.loc.f, 6);
});

test('a second player can hop in on the way if called in the same direction', () => {
  const { m, press, idle } = setup(2);
  const a = m.players.get(1)!; const b = m.players.get(2)!;
  a.x = 30; b.x = 30; a.loc = { t: 'c', f: 1, r: 0 }; b.loc = { t: 'c', f: 4, r: 0 };
  press(1, ['e']); idle(5);         // car is already on floor 1: doors open
  press(1, ['e']); press(1, ['9']); // a rides to 9
  press(2, ['e'], { j: true });     // b calls "up" from floor 4
  let stopped = false;
  for (let i = 0; i < 30 * 12 && !stopped; i++) { idle(1); stopped = m.elev.state === 'open' && m.elev.floor === 4; }
  assert.ok(stopped, 'car stopped at 4 on the way up');
  press(2, ['e']);
  assert.equal(b.loc.t, 'e');
  assert.equal(a.loc.t, 'e'); // both in the same car, free to fight
});

test('shooting hits the first player in line; prep time blocks damage', () => {
  const prepped = setup(2, 10);
  const p1 = prepped.m.players.get(1)!, p2 = prepped.m.players.get(2)!;
  p1.loc = p2.loc = { t: 'c', f: 5, r: 0 }; p1.x = 200; p2.x = 260; p1.face = 1;
  p1.weapons.add('pistol'); p1.cur = 'pistol'; p1.ammo = 5;
  prepped.press(1, [], { a: true }, 20);
  assert.equal(p2.hp, 100, 'no damage during prep');

  const { m, press } = setup(2, 0);
  const a = m.players.get(1)!, b = m.players.get(2)!;
  a.loc = b.loc = { t: 'c', f: 5, r: 0 }; a.x = 200; b.x = 260;
  a.weapons.add('pistol'); a.cur = 'pistol'; a.ammo = 5;
  press(1, [], { a: true }, 12);
  assert.ok(b.hp < 100 && a.ammo < 5, `hp ${b.hp} ammo ${a.ammo}`);
});

test('bases: plates block walking, sledgehammer breaks them and the core; no base = elimination and win', () => {
  const { m, press, idle, ended } = setup(2, 0);
  const a = m.players.get(1)!, b = m.players.get(2)!;
  const f = b.floor;
  a.loc = b.loc = { t: 'c', f, r: 0 };
  b.x = 800; press(2, ['e']);
  b.scrap = 4; b.x = 770; press(2, ['f']); press(2, ['f']);
  assert.equal(m.bases.get(2)!.L.length, 2);
  b.x = 800; b.x = 1000; // owner leaves; stands to the right
  a.x = 600; a.weapons.add('sledge'); a.cur = 'sledge'; a.face = 1;
  press(1, [], { r: true }, 90);
  assert.ok(a.x < 800 - 10 - 16, `blocked at ${a.x}`);
  // hammer the plates
  for (let i = 0; i < 12; i++) press(1, [], { a: true }, 30);
  const base = m.bases.get(2);
  assert.ok(!base || base.L.every((hp) => hp <= 0), 'plates gone');
  for (let i = 0; i < 40 && m.bases.has(2); i++) { a.x = Math.min(a.x, 770); press(1, [], { r: true, a: true }, 30); }
  assert.equal(m.bases.has(2), false, 'core destroyed');
  // b dies without a base -> eliminated, a wins
  b.hp = 1; b.x = 1000;
  m.damagePlayer(b, 50, a, 0);
  idle(2);
  assert.equal(b.eliminated, true);
  assert.equal(ended()?.winner, 1);
  assert.equal(ended()?.results[0].place, 1);
  void PLATE_HP;
});

test('respawn at base after death while the base stands', () => {
  const { m, press, idle } = setup(2, 0);
  const a = m.players.get(1)!, b = m.players.get(2)!;
  b.loc = { t: 'c', f: b.floor, r: 0 }; b.x = 600; press(2, ['e']);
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

test('picking up 2 pieces of one set activates it; armor reduces damage', () => {
  const { m, idle } = setup(2, 0);
  const a = m.players.get(1)!;
  a.x = 500; a.loc = { t: 'c', f: a.floor, r: 0 };
  m.addItem(`c${a.floor}`, 'ginger_outfit', 500); m.addItem(`c${a.floor}`, 'ginger_hat', 500);
  idle(2);
  assert.equal(a.set, 'ginger');
  assert.ok(a.effWeapons().includes('cane'));
  m.damagePlayer(a, 20, null, 0);
  assert.equal(a.hp, 100 - 16);
});
