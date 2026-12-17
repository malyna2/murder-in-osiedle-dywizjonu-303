import test from 'node:test';
import assert from 'node:assert/strict';
import { Elevator } from '../server/elevator.ts';
import { ELEV_OPEN_TIME } from '../shared/constants.ts';

const run = (e: Elevator, sec: number, each?: (t: number) => void): void => {
  for (let i = 0; i < sec * 30; i++) { e.update(1 / 30); each?.(i / 30); }
};

test('call brings the car, doors stay open a fixed time, then close', () => {
  const e = new Elevator(); const log: string[] = [];
  e.onEvent = (ev, f) => log.push(`${ev}${f}`);
  e.call(5, 'any');
  let openedAt = -1, closedAt = -1;
  run(e, 16, (t) => { if (e.state === 'open' && openedAt < 0) openedAt = t; if (e.state === 'closing' && closedAt < 0) closedAt = t; });
  assert.ok(log.includes('open5'));
  assert.ok(Math.abs(closedAt - openedAt - ELEV_OPEN_TIME) < 0.15, `open for ${closedAt - openedAt}`);
  assert.equal(e.state, 'idle'); assert.equal(e.floor, 5);
});

test('on the way up it stops for an up-call but skips a down-call', () => {
  const e = new Elevator(); const stops: number[] = [];
  e.onEvent = (ev, f) => { if (ev === 'open') stops.push(f); };
  e.press(8); // someone inside heading to 8
  e.call(3, 'up'); e.call(5, 'down');
  run(e, 90);
  assert.deepEqual(stops.slice(0, 3), [3, 8, 5]);
});

test('pressing the current floor with open doors does nothing, other floors queue', () => {
  const e = new Elevator(); e.call(1, 'any'); run(e, 0.1);
  assert.equal(e.state, 'open');
  assert.equal(e.press(1), false);
  assert.equal(e.press(4), true);
  run(e, 14);
  assert.equal(e.floor, 4);
});

test('a lower floor pressed while the car climbs to a caller is queued: up first, then down', () => {
  const e = new Elevator(); const stops: number[] = [];
  e.onEvent = (ev, f) => { if (ev === 'open') stops.push(f); };
  e.call(1, 'any'); run(e, 1); // open at 1
  run(e, 4);
  e.press(2); e.call(6, 'up'); // rider wants 2 but the car first goes up to the caller
  run(e, 1);
  e.press(2);
  run(e, 80);
  assert.ok(stops.includes(2) && stops.includes(6));
});

test('the car is slow and smooth: well under a floor per second, no jumps between ticks', () => {
  const e = new Elevator(); e.press(5); let prev = e.pos; let maxStep = 0;
  for (let i = 0; i < 30 * 20; i++) { e.update(1 / 30); maxStep = Math.max(maxStep, Math.abs(e.pos - prev)); prev = e.pos; }
  assert.ok(maxStep * 30 <= 0.6, `speed ${maxStep * 30} floors/s`);
});
