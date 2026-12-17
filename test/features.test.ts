import test from 'node:test';
import assert from 'node:assert/strict';
import { Match } from '../server/match.ts';
import { Lobby } from '../server/lobby.ts';
import type { Act, ServerMsg } from '../shared/protocol.ts';
import { DOOR_XS, FURN_SLOTS, ROOMS_PER_FLOOR, ROOM_DOOR_X } from '../shared/constants.ts';

function setup(n = 2, opts: { seed?: number; events?: { off?: boolean; first?: number } } = {}) {
  const inbox: ServerMsg[][] = [];
  const parts = Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `P${i + 1}`, color: i, send: (m: ServerMsg) => { (inbox[i] ??= []).push(m); } }));
  const m = new Match(parts, { seed: opts.seed ?? 42, prep: 0, events: opts.events ?? { off: true }, onEnd: () => {} });
  const seqs = new Map<number, number>();
  const press = (id: number, acts: Act[] = [], keys: { l?: boolean; r?: boolean; a?: boolean } = {}, ticks = 1) => {
    for (let i = 0; i < ticks; i++) {
      const seq = (seqs.get(id) ?? 0) + 1; seqs.set(id, seq);
      m.input(id, { seq, l: !!keys.l, r: !!keys.r, s: false, a: !!keys.a, j: false, acts: i === 0 ? acts : [] });
      m.step();
    }
  };
  const idle = (t: number) => { for (let i = 0; i < t; i++) m.step(); };
  const snap = (i: number) => { const l = inbox[i].filter((x) => x.t === 's'); return l[l.length - 1] as Extract<ServerMsg, { t: 's' }>; };
  const at = (id: number, loc: 'c' | 'r', x: number, r = 0) => { const p = m.players.get(id)!; p.loc = { t: loc, f: p.floor, r }; p.x = x; p.z = 0; return p; };
  return { m, press, idle, snap, at };
}

test('apartments: themes, a fuse room, locked doors with a better loot, key and crowbar open them', () => {
  const { m, press, at } = setup(4, { seed: 5 });
  const themes = new Set<string>(); let locked = 0; let fuse = 0;
  for (const [k, r] of m.rooms) { themes.add(r.theme); if (r.locked) locked++; if (r.theme === 'fuse') fuse++; void k; }
  assert.ok(themes.size >= 4, 'several themes');
  assert.ok(fuse >= 1 && locked >= 1);
  const [lk] = [...m.rooms].find(([, r]) => r.locked)!;
  const [f, ri] = lk.slice(1).split('-').map(Number);
  const p = m.players.get(1)!; p.floor = f; at(1, 'c', DOOR_XS[ri]);
  press(1, ['f']);
  assert.equal(p.loc.t, 'c', 'locked without a key');
  p.inv.key = 1;
  press(1, ['f']);
  assert.equal(p.loc.t, 'r'); assert.equal(p.inv.key, 0, 'key is used up'); assert.equal(m.rooms.get(lk)!.locked, false);
  // crowbar on another locked room
  const second = [...m.rooms].find(([k, r]) => r.locked && k !== lk);
  if (second) {
    const [f2, r2] = second[0].slice(1).split('-').map(Number);
    p.floor = f2; at(1, 'c', DOOR_XS[r2]); p.weapons.add('crowbar');
    press(1, ['f']);
    assert.equal(p.loc.t, 'r'); assert.equal(p.weapons.has('crowbar'), true, 'crowbar stays');
  }
});

test('themed rooms drop themed loot and the fuse box ends a blackout', () => {
  const { m, press, idle } = setup(2, { seed: 3 });
  const fuse = [...m.rooms].find(([, r]) => r.theme === 'fuse')![0];
  const furn = m.furn.get(fuse)!;
  assert.ok(furn.some((x) => x.t === 'fusebox'));
  const [f, r] = fuse.slice(1).split('-').map(Number);
  const p = m.players.get(1)!; p.floor = f; p.loc = { t: 'r', f, r }; p.x = furn.find((x) => x.t === 'fusebox')!.x;
  m.forceEvent('blackout');
  assert.equal(m.elev.holdKind, 'blackout');
  press(1, ['f']); idle(30 * 3);
  assert.equal(m.sched.cur, null, 'lights are back');
  assert.equal(m.elev.holdLeft, 0);
  void ROOMS_PER_FLOOR; void FURN_SLOTS; void ROOM_DOOR_X;
});

test('blackout: elevator stands, players beyond the lantern are hidden', () => {
  const { m, snap, at, idle } = setup(2);
  at(1, 'c', 300); at(2, 'c', 600); m.players.get(2)!.floor = m.players.get(1)!.floor; m.players.get(2)!.loc = { t: 'c', f: m.players.get(1)!.floor, r: 0 };
  idle(1);
  assert.equal(snap(0).players.length, 2);
  m.forceEvent('blackout'); idle(1);
  assert.equal(snap(0).players.length, 1, 'only yourself in the dark');
  assert.ok(snap(0).ev && snap(0).ev!.k === 'blackout');
  assert.ok(snap(0).elev.hold);
  m.players.get(2)!.x = 330; idle(1);
  assert.equal(snap(0).players.length, 2, 'inside the lantern radius');
});

test('stuck elevator keeps the car shut, a crowbar swing frees it', () => {
  const { m, press, idle } = setup(2);
  const a = m.players.get(1)!;
  a.loc = { t: 'e', f: 0, r: 0 }; a.x = 80;
  m.forceEvent('stuck'); idle(30);
  assert.equal(m.elev.doorsOpen, false);
  press(1, ['f']); assert.equal(a.loc.t, 'e', 'cannot leave');
  a.weapons.add('crowbar'); a.cur = 'crowbar'; a.face = 1;
  press(1, [], { a: true }, 2);
  assert.equal(m.elev.holdLeft, 0, 'pried open');
  assert.equal(m.sched.cur, null);
});

test('midnight chimes: double damage and gifts fall; the scheduler never overlaps events', () => {
  const { m, at } = setup(2);
  const a = at(1, 'c', 400); const b = at(2, 'c', 420); b.floor = a.floor; b.loc = { t: 'c', f: a.floor, r: 0 };
  m.damagePlayer(b, 10, a, 0); assert.equal(b.hp, 90);
  m.forceEvent('chimes');
  const gifts = () => m.items.filter((i) => i.k === 'gift').length;
  assert.ok(gifts() >= 1, 'a gift fell at once');
  m.damagePlayer(b, 10, a, 0); assert.equal(b.hp, 70, 'double');
  const s = setup(2, { events: { first: 1 } });
  const seen: string[] = [];
  for (let i = 0; i < 30 * 600; i++) { s.m.step(); const c = s.m.sched.cur; if (c) { const key = c.k + c.st; if (seen[seen.length - 1] !== key) seen.push(key); } }
  assert.ok(seen.length >= 6, 'several events ran');
  for (let i = 0; i < seen.length; i += 2) assert.ok(seen[i].endsWith('warn') && seen[i + 1]?.endsWith('on') !== false, 'warning comes before every event');
});

test('statuses: bleeding hurts and green dye stops it, painkiller softens blows, valerian clears a stun', () => {
  const { m, press, idle, at } = setup(2);
  const a = at(1, 'c', 400); const b = at(2, 'c', 700); b.floor = a.floor; b.loc = { t: 'c', f: a.floor, r: 0 };
  m.addStatus(a, 'bleed', 5); idle(60);
  assert.ok(a.hp <= 97 && a.hp >= 93, `bled ${a.hp}`);
  a.inv.greenka = 1; press(1, ['u']);
  assert.equal(a.st.has('bleed'), false); idle(60); const hp = a.hp; idle(30); assert.equal(a.hp, hp);
  a.inv.painkiller = 1; press(1, ['u']); assert.ok(a.st.has('pain'));
  const before = a.hp; m.damagePlayer(a, 20, b, 100); assert.equal(before - a.hp, 14); assert.equal(a.kb, 0, 'no knockback');
  m.addStatus(b, 'stun', 3); b.inv.valerian = 1; assert.ok(b.lock > 0); press(2, ['u']);
  assert.equal(b.lock, 0); assert.equal(b.st.has('stun'), false);
});

test('statuses slow the walker and show up in the snapshot', () => {
  const { m, press, at, snap } = setup(2);
  const a = at(1, 'c', 300);
  press(1, [], { r: true }, 30); const free = a.x - 300;
  a.x = 300; m.addStatus(a, 'slow', 5); press(1, [], { r: true }, 30);
  assert.ok(a.x - 300 < free * 0.75, 'slower');
  assert.ok(snap(0).you.st.some(([k]) => k === 'slow'));
  assert.ok(snap(0).you.spd < 1);
});

test('traps: mousetrap bites an enemy once, not its owner; puddle slides; mandarin peel is a trap', () => {
  const { m, press, idle, at } = setup(2);
  const a = at(1, 'c', 400); const b = at(2, 'c', 500); b.floor = a.floor; b.loc = { t: 'c', f: a.floor, r: 0 };
  a.inv.trap_mouse = 1;
  press(1, ['t']); assert.equal(a.inv.trap_mouse, 0); assert.equal(m.traps.length, 1);
  idle(40); assert.equal(a.hp, 100, 'owner is safe');
  b.x = 400; idle(2);
  assert.equal(b.hp, 88); assert.ok(b.st.has('stun')); assert.equal(m.traps.length, 0, 'spent');
  a.x = 450; a.inv.trap_puddle = 1; press(1, ['t']); idle(40);
  b.x = 450; b.lock = 0; idle(2); assert.ok(b.st.has('slip'));
  const c = a; c.mandarin = 1; c.hp = 50; c.x = 600; press(1, ['h']);
  assert.ok(m.traps.some((t) => t.k === 'peel'));
});

test('throwables: flashbang blinds, petard hurts and breaks a base, champagne knocks back', () => {
  const { m, press, idle, at } = setup(2);
  const a = at(1, 'c', 300); const b = at(2, 'c', 380); b.floor = a.floor; b.loc = { t: 'c', f: a.floor, r: 0 };
  a.face = 1; a.inv.flashbang = 1; a.inv.petard = 1; a.inv.champagne = 1;
  press(1, ['g']); idle(40); assert.ok(b.st.has('blind'), 'blinded');
  b.st.clear(); m.bases.set(2, { key: 2, owner: 2, floor: b.floor, loc: { t: 'c', f: b.floor, r: 0 }, lk: `c${b.floor}`, x: 390, hp: 150, mhp: 150, lvl: 0 });
  a.x = 330; b.x = 390; press(1, ['g']); idle(60);
  assert.ok(b.hp < 100, 'petard hurt'); assert.ok(m.bases.get(2)!.hp < 150, 'petard hit the base');
  b.hp = 100; b.st.clear(); b.x = 385; a.x = 330; a.atkCd = 0; press(1, ['g']); idle(40);
  assert.ok(b.x > 400 || b.st.has('blind'));
});

test('weapons: shotgun costs two shells, pan reflects a bullet, poker and extinguisher work, R cycles', () => {
  const { m, press, idle, at } = setup(2);
  const a = at(1, 'c', 300); const b = at(2, 'c', 360); b.floor = a.floor; b.loc = { t: 'c', f: a.floor, r: 0 };
  a.weapons.add('shotgun'); a.cur = 'shotgun'; a.ammo = 4; a.face = 1;
  press(1, [], { a: true }, 3); idle(10);
  assert.equal(a.ammo, 2); assert.ok(b.hp <= 70, `shotgun ${b.hp}`);
  b.hp = 100; b.weapons.add('pan'); b.cur = 'pan'; b.face = -1; b.x = 380; a.x = 300; a.cur = 'pistol'; a.weapons.add('pistol'); a.ammo = 6; a.atkCd = 0;
  press(2, [], { a: true }, 1); // swing the pan
  press(1, [], { a: true }, 1);
  idle(30);
  assert.equal(b.hp, 100, 'pan parried');
  assert.ok(a.hp < 100, 'bullet came back');
  const c = m.players.get(1)!; c.weapons.add('extinguisher'); c.cur = 'fist';
  const seen = new Set<string>(); for (let i = 0; i < 12; i++) { press(1, ['r']); seen.add(c.curWeapon()); }
  assert.ok(seen.has('extinguisher') && seen.has('shotgun') && seen.has('fist'), [...seen].join());
});

test('rarity and new items: pickup stacks, caps, death spills everything', () => {
  const { m, press, idle, at } = setup(2);
  const a = at(1, 'c', 300); const b = at(2, 'c', 900);
  for (let i = 0; i < 5; i++) { m.addItem(`c${a.floor}`, 'painkiller', 300); press(1, ['e']); }
  assert.equal(a.inv.painkiller, 3, 'capped at 3');
  a.weapons.add('crowbar'); a.inv.key = 2;
  m.addStatus(a, 'bleed', 5);
  m.damagePlayer(a, 999, b, 0); idle(5);
  assert.equal(a.st.size, 0);
  const kinds = m.items.filter((i) => i.noPickBy === 1).map((i) => i.k);
  assert.ok(kinds.includes('crowbar') && kinds.filter((k) => k === 'key').length === 2 && kinds.filter((k) => k === 'painkiller').length === 3, kinds.join());
});

test('stash opens like a gift into good items', () => {
  const { m, press, at } = setup(2);
  const a = at(1, 'c', 300);
  m.addItem(`c${a.floor}`, 'stash', 300); const before = m.items.length; press(1, ['e']);
  assert.ok(m.items.length - before >= 2);
});

test('bots: a four-bot match runs, bots build bases, fight and the match ends', () => {
  const parts = Array.from({ length: 4 }, (_, i) => ({ id: 101 + i, name: `B${i}`, color: i, send: () => {}, bot: true }));
  let ended = false;
  const m = new Match(parts, { seed: 7, prep: 5, events: { first: 20, gap: [10, 15] }, onEnd: () => { ended = true; } });
  for (let t = 0; t < 30 * 1500 && !m.ended; t++) m.step();
  assert.ok(ended, 'bots finish the match');
  const kills = [...m.players.values()].reduce((s, p) => s + p.kills, 0);
  assert.ok(kills >= 3);
});

test('lobby: the host adds bots and the match starts without other humans', async () => {
  const lobby = new Lobby(2, { prep: 0 });
  const got: ServerMsg[] = [];
  lobby.connect({ id: 1, send: (m) => got.push(m), close: () => {} });
  lobby.handle(1, { t: 'join', name: 'Host' });
  lobby.handle(1, { t: 'bots', n: 3 });
  const last = () => got.filter((x) => x.t === 'lobby').pop() as Extract<ServerMsg, { t: 'lobby' }>;
  assert.equal(last().bots, 3);
  lobby.handle(1, { t: 'bots', n: 99 }); assert.equal(last().bots, 7);
  lobby.handle(1, { t: 'bots', n: 2 });
  lobby.handle(1, { t: 'start' });
  assert.notEqual(last().countdown, null);
  await new Promise((r) => setTimeout(r, 5400));
  const start = got.find((x) => x.t === 'start') as Extract<ServerMsg, { t: 'start' }>;
  assert.ok(start && start.roster.length === 3, 'one human and two bots');
  lobby.shutdown();
});
