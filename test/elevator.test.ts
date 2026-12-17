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
  run(e, 12, (t) => { if (e.state === 'open' && openedAt < 0) openedAt = t; if (e.state === 'closing' && closedAt < 0) closedAt = t; });
  assert.ok(log.includes('open5'));
  assert.ok(Math.abs(closedAt - openedAt - ELEV_OPEN_TIME) < 0.15, `open for ${closedAt - openedAt}`);
  assert.equal(e.state, 'idle'); assert.equal(e.floor, 5);
});

test('on the way up it stops for an up-call but skips a down-call', () => {
  const e = new Elevator(); const stops: number[] = [];
  e.onEvent = (ev, f) => { if (ev === 'open') stops.push(f); };
  e.press(8); // someone inside heading to 8
  e.call(3, 'up'); e.call(5, 'down');
  run(e, 30);
  assert.deepEqual(stops.slice(0, 3), [3, 8, 5]);
});

test('pressing the current floor with open doors does nothing, other floors queue', () => {
  const e = new Elevator(); e.call(1, 'any'); run(e, 0.1);
  assert.equal(e.state, 'open');
  assert.equal(e.press(1), false);
  assert.equal(e.press(4), true);
  run(e, 10);
  assert.equal(e.floor, 4);
});
