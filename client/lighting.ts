import { EVENT_DEFS, INV_KINDS, STATUS_INFO, itemInfo } from '../shared/content.ts';
import type { EventKind, StatusId } from '../shared/content.ts';
import { GROUND_Y, VIEW_W, WEAPONS, WORLD_H } from '../shared/constants.ts';
import type { Snapshot } from '../shared/protocol.ts';
import { drawIcon } from './icons.ts';
import { wtext } from './text.ts';

type C = CanvasRenderingContext2D;
const rect = (c: C, x: number, y: number, w: number, h: number, col: string): void => { c.fillStyle = col; c.fillRect(x, y, w, h); };

/** Darkness of a blackout, the white-out of a flashbang, water of a flood, gold edge of the midnight chimes. `sx` is our screen x. */
export function drawLighting(c: C, s: Snapshot, sx: number, t: number): void {
  const y = s.you; const ev = s.ev; const loc = s.view.loc;
  const on = ev && ev.st === 'on';
  if (on && ev.k === 'flood' && loc[0] !== 'e') {
    const top = GROUND_Y - 3 + Math.sin(t * 3) * 0.6;
    c.save(); c.globalAlpha = 0.28; c.fillStyle = '#3a8ae0'; c.fillRect(0, top, VIEW_W, WORLD_H - top); c.globalAlpha = 0.5; c.fillStyle = '#a8d8ff';
    for (let x = 0; x < VIEW_W; x += 8) c.fillRect(x + ((t * 20) % 8), top, 4, 0.7);
    c.restore();
  }
  if (on && ev.k === 'chimes') {
    c.save(); c.globalAlpha = 0.18 + Math.sin(t * 6) * 0.08; c.strokeStyle = '#ffd060'; c.lineWidth = 3; c.strokeRect(1.5, 1.5, VIEW_W - 3, WORLD_H - 3); c.restore();
  }
  if (on && ev.k === 'blackout' && loc[0] === 'e') {
    c.save(); c.globalAlpha = 0.18 + Math.sin(t * 5) * 0.1; c.fillStyle = '#ff2020'; c.fillRect(0, 0, VIEW_W, WORLD_H); c.restore();
  }
  if (y.vis > 0 && y.alive) {
    const blind = y.st.some(([k]) => k === 'blind');
    const g = c.createRadialGradient(sx, GROUND_Y - 12, y.vis * 0.35, sx, GROUND_Y - 12, y.vis * 1.05);
    const col = blind ? '255,255,255' : '2,3,12';
    g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(1, `rgba(${col},${blind ? 0.92 : 0.95})`);
    c.fillStyle = g; c.fillRect(0, 0, VIEW_W, WORLD_H);
  }
}

/** Event timer, own statuses, the weapon on R and the backpack of new items. */
export function drawHud2(c: C, s: Snapshot, t: number): void {
  const y = s.you;
  if (!y.alive) return;
  if (s.ev) {
    const d = EVENT_DEFS[s.ev.k as EventKind];
    const txt = s.ev.st === 'warn' ? `${d.name} через ${s.ev.left}c` : `${d.name}: ${s.ev.left}c`;
    const blink = s.ev.st === 'warn' && Math.floor(t * 3) % 2;
    rect(c, 70, 1, 180, 8, 'rgba(0,0,0,0.55)');
    wtext(c, txt, VIEW_W / 2, 7.2, s.ev.st === 'warn' ? (blink ? '#fff' : '#ffb030') : '#ff6a5a', 'center', 5.5);
  }
  let py = 12;
  for (const [k, left] of y.st) {
    const i = STATUS_INFO[k as StatusId]; if (!i) continue;
    rect(c, 2, py - 5, 58, 6.5, 'rgba(0,0,0,0.55)');
    wtext(c, `${i.name}${left < 100 ? ' ' + Math.ceil(left) : ''}`, 4, py, i.color, 'left', 4.5);
    py += 7;
  }
  // weapon
  rect(c, 2, WORLD_H - 11, 74, 6.5, 'rgba(0,0,0,0.5)');
  wtext(c, `[R] ${WEAPONS[y.cur].name}`, 4, WORLD_H - 6.2, '#cfd4f0', 'left', 4.5);
  // backpack
  let iy = 12;
  for (const k of INV_KINDS) {
    const n = y.inv[k] ?? 0; if (n <= 0) continue;
    const info = itemInfo(k);
    const key = /^trap_/.test(k) ? 'T' : ['flashbang', 'petard', 'champagne'].includes(k) ? 'G' : k === 'key' ? '' : 'U';
    rect(c, VIEW_W - 36, iy - 1, 35, 10, 'rgba(0,0,0,0.55)');
    drawIcon(c, k, VIEW_W - 29, iy + 8, 0.75);
    wtext(c, `x${n}`, VIEW_W - 22, iy + 6.5, '#fff', 'left', 4.5);
    if (key) wtext(c, key, VIEW_W - 5, iy + 6.5, '#ffe08a', 'right', 4);
    void info;
    iy += 11;
  }
}
