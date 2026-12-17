import test from 'node:test';
import assert from 'node:assert/strict';
import { stepMove } from '../shared/physics.ts';
import type { MoveState } from '../shared/physics.ts';
import { PLATE_H } from '../shared/constants.ts';

const mk = (): MoveState => ({ x: 100, z: 0, vz: 0, kb: 0, lock: 0 });
const none = { l: false, r: false, j: false };

test('walking right moves at constant speed and respects bounds', () => {
  const s = mk();
  for (let i = 0; i < 30; i++) stepMove(s, { ...none, r: true }, [], 0, 1000);
  assert.ok(s.x > 170 && s.x < 190);
  for (let i = 0; i < 300; i++) stepMove(s, { ...none, r: true }, [], 0, 150);
  assert.equal(s.x, 150);
});

test('jump apex is below plate height, so plates cannot be hopped', () => {
  const s = mk(); let apex = 0;
  stepMove(s, { ...none, j: true }, [], 0, 1000);
  for (let i = 0; i < 40; i++) { stepMove(s, none, [], 0, 1000); apex = Math.max(apex, s.z); }
  assert.ok(apex > 20 && apex < PLATE_H, `apex ${apex}`);
  assert.equal(s.z, 0);
});

test('solid plates block walking from both sides', () => {
  const wall = [{ x0: 120, x1: 128, h: PLATE_H }];
  const s = mk();
  for (let i = 0; i < 60; i++) stepMove(s, { ...none, r: true }, wall, 0, 1000);
  assert.ok(s.x <= 115.01);
  const t: MoveState = { ...mk(), x: 200 };
  for (let i = 0; i < 90; i++) stepMove(t, { ...none, l: true }, wall, 0, 1000);
  assert.ok(t.x >= 133 - 0.01);
});

test('locked players ignore input; knockback decays', () => {
  const s = mk(); s.lock = 0.5;
  for (let i = 0; i < 10; i++) stepMove(s, { ...none, r: true, j: true }, [], 0, 1000);
  assert.equal(s.x, 100); assert.equal(s.z, 0);
  const k = mk(); k.kb = 200;
  for (let i = 0; i < 90; i++) stepMove(k, none, [], 0, 1000);
  assert.ok(k.x > 100 && k.kb === 0);
});
