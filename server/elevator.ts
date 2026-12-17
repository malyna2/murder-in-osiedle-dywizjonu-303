import { ELEV_CLOSE_TIME, ELEV_OPEN_TIME, ELEV_SPEED } from '../shared/constants.ts';
import type { ElevState } from '../shared/protocol.ts';

export type CallDir = 'up' | 'down' | 'any';
export type ElevEvent = 'open' | 'close' | 'arrive' | 'ding';

/**
 * One elevator for the whole building. Stops at floors where it was called in the direction of travel,
 * so a second player can hop in on the way. Doors stay open for a fixed time.
 */
export class Elevator {
  pos = 1; // fractional floor
  state: ElevState['state'] = 'idle';
  dir: -1 | 0 | 1 = 0;
  timer = 0;
  targets = new Set<number>();
  calls = new Map<number, Set<CallDir>>();
  holdLeft = 0; // stopped by an event (blackout, stuck): doors shut, nothing moves
  holdKind: 'blackout' | 'stuck' | null = null;
  onEvent: (e: ElevEvent, floor: number) => void = () => {};

  constructor(readonly maxFloor = 9) {}

  get floor(): number { return Math.round(this.pos); }
  get atFloor(): boolean { return Math.abs(this.pos - Math.round(this.pos)) < 1e-6; }
  get doorsOpen(): boolean { return this.state === 'open'; }

  /** Stop the car for `secs` seconds. Doors that are open close first. */
  hold(secs: number, kind: 'blackout' | 'stuck'): void {
    this.holdLeft = secs; this.holdKind = kind;
    if (this.state === 'open') { this.state = 'closing'; this.timer = ELEV_CLOSE_TIME; this.onEvent('close', this.floor); }
  }
  release(): void { this.holdLeft = 0; this.holdKind = null; }

  call(floor: number, dir: CallDir): void {
    if (floor < 1 || floor > this.maxFloor) return;
    // doors already open here: nothing to call
    if (this.state === 'open' && this.floor === floor) return;
    let s = this.calls.get(floor);
    if (!s) { s = new Set(); this.calls.set(floor, s); }
    if (!s.has(dir)) { s.add(dir); this.onEvent('ding', floor); }
  }

  press(floor: number): boolean {
    if (floor < 1 || floor > this.maxFloor) return false;
    if (this.state === 'open' && this.floor === floor) return false;
    if (this.state === 'moving' && Math.abs(this.pos - floor) < 1e-6) return false;
    this.targets.add(floor);
    return true;
  }

  private anyBeyond(from: number, dir: number): boolean {
    for (let f = from + dir; f >= 1 && f <= this.maxFloor; f += dir) {
      if (this.targets.has(f) || this.calls.has(f)) return true;
    }
    return false;
  }

  private shouldStop(f: number): boolean {
    if (this.targets.has(f)) return true;
    const c = this.calls.get(f);
    if (!c) return false;
    if (c.has('any')) return true;
    if (this.dir === 1 && c.has('up')) return true;
    if (this.dir === -1 && c.has('down')) return true;
    // last stop in this direction: serve the opposite call too
    return !this.anyBeyond(f, this.dir);
  }

  private openHere(): void {
    const f = this.floor;
    this.targets.delete(f);
    this.calls.delete(f);
    this.state = 'open';
    this.timer = ELEV_OPEN_TIME;
    this.onEvent('arrive', f);
    this.onEvent('open', f);
  }

  update(dt: number): void {
    if (this.holdLeft > 0) {
      this.holdLeft -= dt;
      if (this.state === 'closing') { this.timer -= dt; if (this.timer <= 0) { this.state = 'idle'; this.timer = 0; } }
      if (this.holdLeft <= 0) this.release();
      return;
    }
    if (this.state === 'open') {
      this.timer -= dt;
      if (this.timer <= 0) { this.state = 'closing'; this.timer = ELEV_CLOSE_TIME; this.onEvent('close', this.floor); }
      return;
    }
    if (this.state === 'closing') {
      this.timer -= dt;
      if (this.timer <= 0) { this.state = 'idle'; this.timer = 0; }
      return;
    }
    if (this.state === 'idle') {
      const f = this.floor;
      if (this.targets.has(f) || this.calls.has(f)) { this.openHere(); return; }
      let d: -1 | 0 | 1 = 0;
      if (this.dir !== 0 && this.anyBeyond(f, this.dir)) d = this.dir;
      else if (this.anyBeyond(f, 1) && (this.dir !== -1 || !this.anyBeyond(f, -1))) d = 1;
      else if (this.anyBeyond(f, -1)) d = -1;
      else if (this.anyBeyond(f, 1)) d = 1;
      if (d === 0) { this.dir = 0; return; }
      this.dir = d;
      this.state = 'moving';
    }
    if (this.state === 'moving') {
      const step = this.dir * ELEV_SPEED * dt;
      const next = this.pos + step;
      const crossed = this.dir === 1 ? Math.floor(next + 1e-9) : Math.ceil(next - 1e-9);
      const startF = this.dir === 1 ? Math.floor(this.pos + 1e-9) : Math.ceil(this.pos - 1e-9);
      // reached/passed an integer floor in this step?
      if (crossed !== startF || Math.abs(next - Math.round(next)) < 1e-9) {
        const f = Math.round(this.dir === 1 ? Math.max(crossed, startF + (Math.abs(this.pos - startF) < 1e-9 ? 1 : 0)) : Math.min(crossed, startF - (Math.abs(this.pos - startF) < 1e-9 ? 1 : 0)));
        if (f >= 1 && f <= this.maxFloor && Math.abs(next - f) <= Math.abs(step) + 1e-9 && (this.dir === 1 ? next >= f - 1e-9 : next <= f + 1e-9)) {
          if (this.shouldStop(f)) { this.pos = f; this.openHere(); return; }
          if (!this.anyBeyond(f, this.dir)) { this.pos = f; this.state = 'idle'; return; }
        }
      }
      this.pos = Math.min(this.maxFloor, Math.max(1, next));
    }
  }

  view(): ElevState {
    return {
      pos: Math.round(this.pos * 1000) / 1000,
      state: this.state, dir: this.dir, hold: this.holdLeft > 0, timer: Math.round(this.timer * 100) / 100,
      targets: [...this.targets], calls: [...this.calls.keys()],
    };
  }
}
