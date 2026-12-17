import test from 'node:test';
import assert from 'node:assert/strict';
import { freshMove, stepMove } from '../shared/physics.ts';
import { SPEED, SPRINT_MULT, STAM_MAX } from '../shared/constants.ts';

const none = { l: false, r: false, s: false, j: false };

test('walking right moves at constant speed and respects bounds', () => {
  const s = freshMove(100);
  for (let i = 0; i < 30; i++) stepMove(s, { ...none, r: true }, 0, 1000);
  assert.ok(Math.abs(s.x - (100 + SPEED)) < 1);
  for (let i = 0; i < 300; i++) stepMove(s, { ...none, r: true }, 0, 150);
  assert.equal(s.x, 150);
  assert.equal(s.z, 0); assert.equal(s.vz, 0);
});

test('Shift sprints faster and drains stamina; standing still refills it after a short delay', () => {
  const s = freshMove(100);
  for (let i = 0; i < 30; i++) stepMove(s, { ...none, r: true, s: true }, 0, 5000);
  assert.ok(Math.abs(s.x - (100 + SPEED * SPRINT_MULT)) < 1.5, `x ${s.x}`);
  assert.ok(s.stam < STAM_MAX - 20);
  const spent = s.stam;
  for (let i = 0; i < 90; i++) stepMove(s, none, 0, 5000);
  assert.ok(s.stam > spent + 20);
  // Shift without a direction does not burn stamina
  const t = freshMove(100);
  for (let i = 0; i < 30; i++) stepMove(t, { ...none, s: true }, 0, 5000);
  assert.equal(t.stam, STAM_MAX); assert.equal(t.x, 100);
});

test('running dry blocks sprint until stamina recovers', () => {
  const s = freshMove(0);
  for (let i = 0; i < 30 * 3.6; i++) stepMove(s, { ...none, r: true, s: true }, 0, 1e6);
  assert.equal(s.exh, true);
  const x0 = s.x;
  stepMove(s, { ...none, r: true, s: true }, 0, 1e6);
  assert.ok(Math.abs(s.x - x0 - SPEED / 30) < 0.01, 'walking speed while exhausted');
  for (let i = 0; i < 30 * 6; i++) stepMove(s, none, 0, 1e6);
  assert.equal(s.exh, false);
});

test('locked players ignore input; knockback decays', () => {
  const s = freshMove(100); s.lock = 0.5;
  for (let i = 0; i < 10; i++) stepMove(s, { ...none, r: true }, 0, 1000);
  assert.equal(s.x, 100);
  const k = freshMove(100); k.kb = 200;
  for (let i = 0; i < 90; i++) stepMove(k, none, 0, 1000);
  assert.ok(k.x > 100 && k.kb === 0);
});
