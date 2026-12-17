import { STATUS_INFO, itemInfo, RARITY_COLORS } from '../shared/content.ts';
import type { StatusId } from '../shared/content.ts';
import { wtext } from './text.ts';

type C = CanvasRenderingContext2D;
const rect = (c: C, x: number, y: number, w: number, h: number, col: string): void => { c.fillStyle = col; c.fillRect(x, y, w, h); };
const q = (v: number): number => Math.round(v * 2) / 2;

/** Pixel icons of the new items, drawn procedurally (no sprite files). `by` is the bottom edge, `cx` the centre. */
export function drawIcon(c: C, k: string, cx: number, by: number, s = 1): boolean {
  cx = q(cx); by = q(by);
  c.save(); c.translate(cx, by); c.scale(s, s);
  const r = (x: number, y: number, w: number, h: number, col: string): void => rect(c, x, y, w, h, col);
  let ok = true;
  switch (k) {
    case 'painkiller': r(-4, -5, 8, 5, '#000'); r(-3.5, -4.5, 7, 4, '#f4f4f4'); r(-0.5, -4.5, 1, 4, '#e0405a'); r(-3.5, -4.5, 7, 0.5, '#fff'); break;
    case 'valerian': r(-3, -9, 6, 9, '#000'); r(-2.5, -8.5, 5, 8, '#3a6ad0'); r(-1.5, -10.5, 3, 2, '#e8e8e8'); r(-2, -6, 4, 3, '#dfe8ff'); break;
    case 'greenka': r(-3, -9, 6, 9, '#000'); r(-2.5, -8.5, 5, 8, '#2ab04a'); r(-1.5, -10.5, 3, 2, '#e8e8e8'); r(-2, -6, 4, 3, '#c8ffd0'); break;
    case 'ascorbic': r(-4, -6, 8, 6, '#000'); r(-3.5, -5.5, 7, 5, '#ff9a20'); r(-3.5, -5.5, 7, 1, '#ffd070'); r(-2, -3.5, 4, 1, '#fff'); break;
    case 'coffee': r(-4, -6, 7, 6, '#000'); r(-3.5, -5.5, 6, 5, '#f0f0e8'); r(-3, -5, 5, 1.5, '#5a3418'); r(3, -5, 2, 3, '#000'); r(3, -4.5, 1.5, 2, '#f0f0e8'); break;
    case 'olivier': r(-5, -5, 10, 5, '#000'); r(-4.5, -4.5, 9, 4, '#f0e8d0'); r(-4, -6.5, 8, 2.5, '#f8f4e0'); r(-2, -6.5, 1, 1, '#e8453c'); r(1, -6, 1, 1, '#3aa05a'); break;
    case 'holodets': r(-4, -7, 8, 7, '#000'); r(-3.5, -6.5, 7, 6, '#e8c890'); r(-3.5, -6.5, 7, 1, '#fff0c8'); r(-1, -4, 2, 2, '#e8453c'); break;
    case 'flashbang': r(-2.5, -9, 5, 9, '#000'); r(-2, -8.5, 4, 8, '#ffe040'); r(-2, -6, 4, 1.5, '#e8453c'); r(-0.5, -11, 1, 2, '#fff'); break;
    case 'petard': r(-1.5, -8, 3, 8, '#000'); r(-1, -7.5, 2, 7, '#d02020'); r(-1, -5, 2, 1, '#f0d060'); r(-0.5, -10, 1, 2, '#c0c0c0'); r(0, -11, 1, 1, '#ffb030'); break;
    case 'champagne': r(-2.5, -9, 5, 9, '#000'); r(-2, -8.5, 4, 8, '#2a6a3a'); r(-1, -11, 2, 2.5, '#e0b84a'); r(-2, -4, 4, 2.5, '#e8e0c0'); break;
    case 'trap_puddle': r(-5, -2.5, 10, 2.5, '#000'); r(-4.5, -2, 9, 1.5, '#5ab0f0'); r(-2, -2, 3, 0.5, '#c8ecff'); break;
    case 'trap_mouse': r(-5, -3.5, 10, 3.5, '#000'); r(-4.5, -3, 9, 2.5, '#a0703c'); r(-1, -4.5, 3, 1.5, '#c0c0c0'); r(2.5, -2.5, 1.5, 1, '#e0e0e0'); break;
    case 'trap_wire': r(-5, -1, 10, 1, '#000'); r(-5, -2.5, 10, 0.5, '#2a8a3a'); for (let i = 0; i < 4; i++) r(-4 + i * 2.5, -3.5, 1, 1, ['#e8453c', '#ffd040', '#4a9aff', '#4cc24f'][i]); break;
    case 'key': r(-4, -9, 4, 4, '#000'); r(-3.5, -8.5, 3, 3, '#ffd040'); r(-2.5, -7.5, 1, 1, '#000'); r(-2.5, -5.5, 1.5, 6, '#e0b030'); r(-1, -2, 2, 1, '#e0b030'); r(-1, -4, 2, 1, '#e0b030'); break;
    case 'crowbar': r(-1.5, -10, 3, 10, '#000'); r(-0.5, -9.5, 1.5, 9, '#c83030'); r(-3, -10.5, 3, 2, '#c83030'); break;
    case 'pan': r(-4, -6, 8, 1.5, '#000'); r(-4, -5.5, 8, 4, '#3a3a40'); r(-3.5, -5, 7, 3, '#555a64'); r(4, -4.5, 5, 1.5, '#7a4a20'); break;
    case 'poker': r(-0.5, -11, 1.5, 11, '#000'); r(0, -10.5, 0.5, 10, '#6a6a74'); r(-1.5, -11.5, 2.5, 1, '#6a6a74'); r(-0.5, -2, 1.5, 2, '#3a2418'); break;
    case 'extinguisher': r(-3, -9, 6, 9, '#000'); r(-2.5, -8.5, 5, 8, '#d02828'); r(-2.5, -6, 5, 2, '#f0f0f0'); r(-1, -11, 2, 2, '#444'); r(1, -10, 3, 1, '#444'); break;
    case 'shotgun': r(-8, -4.5, 16, 3, '#000'); r(-7.5, -4, 13, 1.5, '#7a7a84'); r(-8, -3, 5, 2.5, '#7a4a20'); r(-3, -3.5, 4, 1, '#2a2a30'); break;
    case 'stash': r(-5, -8, 10, 8, '#000'); r(-4.5, -7.5, 9, 7, '#e8a020'); r(-0.5, -7.5, 1, 7, '#fff0a0'); r(-4.5, -4.5, 9, 1, '#fff0a0'); r(-1.5, -9.5, 3, 2, '#fff0a0'); break;
    default: ok = false;
  }
  c.restore();
  return ok;
}

/** Glow and twinkle under an item of a higher rarity. */
export function rarityGlow(c: C, k: string, cx: number, by: number, t: number): void {
  const rar = itemInfo(k).rarity;
  if (rar < 1) return;
  const col = RARITY_COLORS[rar];
  c.save();
  c.globalAlpha = 0.25 + Math.sin(t * 4 + cx) * 0.1 + rar * 0.05;
  c.fillStyle = col; c.fillRect(q(cx) - 7, by - 1, 14, 1.5); c.fillRect(q(cx) - 5, by - 2, 10, 1);
  c.restore();
  if (Math.floor(t * (3 + rar) + cx) % 4 === 0) rect(c, q(cx) + 4, by - 13, 1, 1, col);
  if (rar >= 2 && Math.floor(t * 5 + cx * 0.3) % 5 === 0) rect(c, q(cx) - 5, by - 9, 1, 1, '#fff');
}

export function drawTrap(c: C, k: string, x: number, own: boolean, t: number): void {
  const name = k === 'puddle' ? 'trap_puddle' : k === 'mouse' ? 'trap_mouse' : k === 'wire' ? 'trap_wire' : null;
  c.save(); c.globalAlpha = own ? 1 : 0.8;
  if (name) drawIcon(c, name, x, 101, 1);
  else { rect(c, q(x) - 3, 98.5, 6, 2, '#e8a020'); rect(c, q(x) - 3, 98.5, 6, 0.5, '#ffd870'); } // mandarin peel
  c.restore();
  if (own && Math.floor(t * 2) % 2) rect(c, q(x) - 0.5, 92, 1, 1, '#ff9a30');
}

export function drawNade(c: C, k: string, x: number, t: number): void {
  const spin = Math.floor(t * 12) % 2;
  const col = k === 'flashbang' ? '#ffe040' : k === 'petard' ? '#d02020' : '#2a6a3a';
  rect(c, q(x) - 1.5, 94 - spin, 3, 4, '#000'); rect(c, q(x) - 1, 94.5 - spin, 2, 3, col);
  if (Math.floor(t * 20) % 2) rect(c, q(x), 92 - spin, 1, 1, '#ffb030');
}

/** Little status badges above a player's HP bar. */
export function drawStatusIcons(c: C, st: string[], x: number, y: number): void {
  const n = st.length; let px = q(x - (n * 6 - 1) / 2);
  for (const s of st) {
    const i = STATUS_INFO[s as StatusId]; if (!i) continue;
    rect(c, px, y, 5, 5, '#000'); rect(c, px + 0.5, y + 0.5, 4, 4, i.bad ? '#3a1020' : '#103a20');
    wtext(c, i.icon, px + 2.5, y + 4.2, i.color, 'center', 4.5);
    px += 6;
  }
}
