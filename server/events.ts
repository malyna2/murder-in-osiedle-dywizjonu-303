import { EVENT_DEFS, EVENT_FIRST, EVENT_GAP, EVENT_KINDS, EVENT_WARN } from '../shared/content.ts';
import type { EventKind } from '../shared/content.ts';
import type { Rng } from './rng.ts';

export interface EventOptions { first?: number; gap?: [number, number]; off?: boolean; only?: EventKind }
export interface EventHooks { start: (k: EventKind) => void; end: (k: EventKind) => void; warn: (k: EventKind) => void }

/** One random event every 2-3 minutes, never two at once, announced 10 s ahead. */
export class EventScheduler {
  cur: { k: EventKind; st: 'warn' | 'on'; left: number } | null = null;
  private next: number;
  private last: EventKind | null = null;
  constructor(private rng: Rng, private opts: EventOptions = {}) {
    this.next = opts.first ?? EVENT_FIRST;
  }

  private choose(): EventKind {
    if (this.opts.only) return this.opts.only;
    const pool = EVENT_KINDS.filter((k) => k !== this.last);
    const total = pool.reduce((s, k) => s + EVENT_DEFS[k].weight, 0);
    let v = this.rng() * total;
    for (const k of pool) { v -= EVENT_DEFS[k].weight; if (v <= 0) return k; }
    return pool[0];
  }

  /** Begin an event now (tests and debugging); the warning phase is skipped. */
  force(k: EventKind, hooks: EventHooks): void {
    if (this.cur) this.finish(hooks);
    this.cur = { k, st: 'on', left: EVENT_DEFS[k].dur };
    this.last = k;
    hooks.start(k);
  }

  private finish(hooks: EventHooks): void {
    const c = this.cur; if (!c) return;
    this.cur = null;
    if (c.st === 'on') hooks.end(c.k);
    const g = this.opts.gap ?? EVENT_GAP;
    this.next = this.now + g[0] + this.rng() * (g[1] - g[0]);
  }
  /** Ends the running event early (the fuse box did it). */
  stop(hooks: EventHooks): void { if (this.cur?.st === 'on') this.finish(hooks); }

  private now = 0;
  update(now: number, dt: number, hooks: EventHooks): void {
    this.now = now;
    if (this.opts.off) return;
    if (!this.cur) {
      if (now >= this.next) {
        const k = this.choose(); this.last = k;
        this.cur = { k, st: 'warn', left: EVENT_WARN };
        hooks.warn(k);
      }
      return;
    }
    this.cur.left -= dt;
    if (this.cur.left > 0) return;
    if (this.cur.st === 'warn') { this.cur = { k: this.cur.k, st: 'on', left: EVENT_DEFS[this.cur.k].dur }; hooks.start(this.cur.k); } else this.finish(hooks);
  }
}
