import {
  CAR_W, CORE_HP, CORE_HW, CORRIDOR_W, DOOR_HW, DOOR_XS, ELEV_CLOSE_TIME, ELEV_OPEN_TIME, FLOORS, GROUND_Y, ITEM_NAMES, MAX_HP, PLATE_H, PLATE_HP,
  PLATE_W, PLAYER_COLORS, ROOM_EXIT_X, ROOM_W, SETS, SHAFT_W, VIEW_H, VIEW_W, WEAPONS, parseSetPiece,
} from '../shared/constants.ts';
import type { SetId, WeaponId } from '../shared/constants.ts';
import type { BulletView, PetView, PlayerView, Snapshot } from '../shared/protocol.ts';
import { Fx } from './fx.ts';
import { sprites } from './sprites.ts';

export interface DrawPlayer extends PlayerView { name: string; color: number; swingT: number; hurtT: number }
export interface Frame {
  snap: Snapshot; players: DrawPlayer[]; pets: PetView[]; bullets: BulletView[];
  meId: number; camX: number; time: number; fx: Fx; roster: Map<number, { name: string; color: number; floor: number }>;
  hint: string; banner: string;
}

const WALL = ['#3d5a45', '#4a4f7a', '#6a4a52', '#4a6a6a', '#6a5a3a'];
const txt = (c: CanvasRenderingContext2D, s: string, x: number, y: number, color = '#fff', align: CanvasTextAlign = 'left', size = 8): void => {
  c.font = `bold ${size}px monospace`; c.textAlign = align; c.textBaseline = 'alphabetic';
  c.fillStyle = '#000'; c.fillText(s, x + 1, y + 1);
  c.fillStyle = color; c.fillText(s, x, y);
};

function mkCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const c = cv.getContext('2d')!; c.imageSmoothingEnabled = false; return [cv, c];
}

// ---------- pre-rendered backgrounds ----------
let corridorBg: HTMLCanvasElement | null = null;
const roomBg: HTMLCanvasElement[] = [];

function wallpaper(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, base: string, dot: string): void {
  c.fillStyle = base; c.fillRect(x, y, w, h);
  c.fillStyle = dot;
  for (let yy = y + 4; yy < y + h; yy += 8) for (let xx = x + ((yy / 8) % 2 ? 2 : 6); xx < x + w; xx += 8) c.fillRect(xx, yy, 1, 1);
}

function garland(c: CanvasRenderingContext2D, x0: number, x1: number, y: number): void {
  const cols = ['#e8453c', '#f0c030', '#3c8de8', '#4cc24f'];
  for (let x = x0; x < x1; x++) {
    const yy = y + Math.round(Math.sin((x - x0) / 8) * 2 + 2);
    c.fillStyle = '#1f5a2c'; c.fillRect(x, yy, 1, 2);
    if ((x - x0) % 12 === 0) { c.fillStyle = cols[((x - x0) / 12) % 4 | 0]; c.fillRect(x, yy + 2, 2, 2); }
  }
}

function getCorridorBg(): HTMLCanvasElement {
  if (corridorBg) return corridorBg;
  const [cv, c] = mkCanvas(CORRIDOR_W, VIEW_H);
  c.fillStyle = '#20243a'; c.fillRect(0, 0, CORRIDOR_W, VIEW_H);
  wallpaper(c, 0, 0, CORRIDOR_W, GROUND_Y - 22, '#3d5a45', '#4a6a52');
  c.fillStyle = '#2d4434'; c.fillRect(0, GROUND_Y - 22, CORRIDOR_W, 22);
  c.fillStyle = '#243629'; c.fillRect(0, GROUND_Y - 22, CORRIDOR_W, 1);
  // floor
  c.fillStyle = '#6b4a35'; c.fillRect(0, GROUND_Y, CORRIDOR_W, VIEW_H - GROUND_Y);
  c.fillStyle = '#5a3d2b';
  for (let x = 0; x < CORRIDOR_W; x += 24) c.fillRect(x, GROUND_Y, 1, VIEW_H - GROUND_Y);
  c.fillRect(0, GROUND_Y + 12, CORRIDOR_W, 1);
  c.fillStyle = '#8a6448'; c.fillRect(0, GROUND_Y, CORRIDOR_W, 1);
  garland(c, SHAFT_W + 4, CORRIDOR_W, 6);
  // ceiling lamps
  for (let x = 130; x < CORRIDOR_W; x += 260) { c.fillStyle = '#f5d96b'; c.fillRect(x, 14, 22, 3); c.fillStyle = '#fff4b0'; c.fillRect(x + 3, 14, 16, 1); }
  // room doors
  DOOR_XS.forEach((dx) => {
    c.fillStyle = '#2a1a10'; c.fillRect(dx - DOOR_HW - 2, GROUND_Y - 58, DOOR_HW * 2 + 4, 58);
    c.fillStyle = '#7a4a2a'; c.fillRect(dx - DOOR_HW, GROUND_Y - 56, DOOR_HW * 2, 56);
    c.fillStyle = '#6a3d20'; c.fillRect(dx - DOOR_HW + 3, GROUND_Y - 51, DOOR_HW - 5, 20); c.fillRect(dx + 2, GROUND_Y - 51, DOOR_HW - 5, 20);
    c.fillRect(dx - DOOR_HW + 3, GROUND_Y - 27, DOOR_HW - 5, 22); c.fillRect(dx + 2, GROUND_Y - 27, DOOR_HW - 5, 22);
    c.fillStyle = '#e0b84a'; c.fillRect(dx + DOOR_HW - 5, GROUND_Y - 28, 2, 2);
    c.fillStyle = '#c8c8c8'; c.fillRect(dx - 8, GROUND_Y - 68, 16, 7);
    // wreath
    c.fillStyle = '#1f6a2c'; c.fillRect(dx - 4, GROUND_Y - 48, 8, 8); c.fillStyle = '#3d5a45'; c.fillRect(dx - 2, GROUND_Y - 46, 4, 4);
    c.fillStyle = '#e8453c'; c.fillRect(dx - 1, GROUND_Y - 41, 2, 2);
  });
  // shaft frame
  c.fillStyle = '#14161f'; c.fillRect(0, 0, SHAFT_W, GROUND_Y);
  c.fillStyle = '#2b2f40'; c.fillRect(SHAFT_W - 2, 0, 2, GROUND_Y);
  for (let y = 4; y < GROUND_Y; y += 10) { c.fillStyle = '#3a3f55'; c.fillRect(2, y, 2, 2); c.fillRect(SHAFT_W - 6, y, 2, 2); }
  corridorBg = cv;
  return cv;
}

function getRoomBg(r: number): HTMLCanvasElement {
  if (roomBg[r]) return roomBg[r];
  const [cv, c] = mkCanvas(ROOM_W, VIEW_H);
  c.fillStyle = '#16182a'; c.fillRect(0, 0, ROOM_W, VIEW_H);
  wallpaper(c, 0, 0, ROOM_W, GROUND_Y, WALL[r % WALL.length], 'rgba(255,255,255,0.12)');
  c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(0, GROUND_Y - 18, ROOM_W, 18);
  c.fillStyle = '#7a5a3a'; c.fillRect(0, GROUND_Y, ROOM_W, VIEW_H - GROUND_Y);
  c.fillStyle = '#684c30'; for (let x = 0; x < ROOM_W; x += 30) c.fillRect(x, GROUND_Y, 1, VIEW_H - GROUND_Y);
  garland(c, 0, ROOM_W, 6);
  // window with snow
  c.fillStyle = '#e8e0d0'; c.fillRect(138, 40, 52, 46);
  c.fillStyle = '#16203a'; c.fillRect(141, 43, 46, 40);
  c.fillStyle = '#ffffff'; for (let i = 0; i < 18; i++) c.fillRect(143 + ((i * 37) % 42), 45 + ((i * 17) % 36), 1, 1);
  c.fillStyle = '#e8e0d0'; c.fillRect(163, 43, 2, 40); c.fillRect(141, 62, 46, 2);
  c.fillStyle = '#dde7f2'; c.fillRect(141, 80, 46, 3);
  // door (exit) at left
  c.fillStyle = '#2a1a10'; c.fillRect(8, GROUND_Y - 58, 34, 58);
  c.fillStyle = '#7a4a2a'; c.fillRect(10, GROUND_Y - 56, 30, 56);
  c.fillStyle = '#e0b84a'; c.fillRect(35, GROUND_Y - 28, 2, 2);
  // xmas tree
  const tx = 286;
  c.fillStyle = '#5a3a1a'; c.fillRect(tx - 2, GROUND_Y - 8, 5, 8);
  for (let i = 0; i < 4; i++) { c.fillStyle = i % 2 ? '#1f6a2c' : '#2a8a3a'; const w = 28 - i * 6; c.fillRect(tx - w / 2, GROUND_Y - 14 - i * 10, w, 10); }
  c.fillStyle = '#f0d030'; c.fillRect(tx - 1, GROUND_Y - 56, 3, 3);
  ['#e8453c', '#3c8de8', '#f0c030', '#e8453c', '#f070b0'].forEach((col, i) => { c.fillStyle = col; c.fillRect(tx - 8 + ((i * 7) % 16), GROUND_Y - 12 - i * 8, 3, 3); });
  // stockings + gifts
  c.fillStyle = '#c8202a'; c.fillRect(60, 36, 8, 12); c.fillRect(60, 46, 12, 4); c.fillStyle = '#fff'; c.fillRect(60, 36, 8, 3);
  c.fillStyle = '#c8202a'; c.fillRect(262, GROUND_Y - 8, 10, 8); c.fillStyle = '#f0c030'; c.fillRect(266, GROUND_Y - 8, 2, 8);
  cv.dataset.ok = '1';
  roomBg[r] = cv;
  return cv;
}

// ---------- drawing helpers ----------
function sprite(c: CanvasRenderingContext2D, name: keyof typeof sprites, x: number, y: number, flip = false, rot = 0): boolean {
  const img = sprites[name]; if (!img) return false;
  c.save(); c.translate(Math.round(x), Math.round(y));
  if (flip) c.scale(-1, 1);
  if (rot) c.rotate(rot);
  c.drawImage(img, -Math.floor(img.width / 2), -img.height);
  c.restore(); return true;
}

function drawItem(c: CanvasRenderingContext2D, k: string, x: number, t: number): void {
  const bob = Math.round(Math.sin(t * 3 + x) * 1);
  const y = GROUND_Y - 1 + bob;
  const set = parseSetPiece(k);
  if (set) {
    const col = SETS[set.set].color;
    c.fillStyle = 'rgba(255,255,255,0.25)'; c.fillRect(Math.round(x) - 7, y - 1, 14, 2);
    if (set.slot === 'outfit') { c.fillStyle = '#000'; c.fillRect(Math.round(x) - 5, y - 11, 10, 10); c.fillStyle = col; c.fillRect(Math.round(x) - 4, y - 10, 8, 8); c.fillStyle = '#fff'; c.fillRect(Math.round(x) - 4, y - 6, 8, 1); }
    else { c.fillStyle = '#000'; c.fillRect(Math.round(x) - 5, y - 9, 10, 8); c.fillStyle = col; c.fillRect(Math.round(x) - 4, y - 8, 8, 6); c.fillStyle = '#fff'; c.fillRect(Math.round(x) - 1, y - 11, 3, 3); }
    if (Math.floor(t * 4 + x) % 4 === 0) { c.fillStyle = '#fff'; c.fillRect(Math.round(x) + 5, y - 13, 1, 1); }
    return;
  }
  switch (k) {
    case 'scrap': sprite(c, 'item_scrap', x, y); break;
    case 'medkit': sprite(c, 'item_medkit', x, y); break;
    case 'pistol': sprite(c, 'item_pistol', x, y); break;
    case 'sledge': sprite(c, 'item_sledgehammer', x, y); break;
    case 'gift': sprite(c, 'item_gift', x, y); break;
    case 'ammo': c.fillStyle = '#000'; c.fillRect(Math.round(x) - 5, y - 7, 10, 7); c.fillStyle = '#c8a030'; c.fillRect(Math.round(x) - 4, y - 6, 8, 5); c.fillStyle = '#6a4a10'; c.fillRect(Math.round(x) - 3, y - 4, 6, 1); break;
    case 'bandage': c.fillStyle = '#000'; c.fillRect(Math.round(x) - 4, y - 7, 8, 7); c.fillStyle = '#f4f0e0'; c.fillRect(Math.round(x) - 3, y - 6, 6, 5); c.fillStyle = '#c8202a'; c.fillRect(Math.round(x) - 1, y - 5, 2, 3); break;
    case 'mandarin': c.fillStyle = '#000'; c.fillRect(Math.round(x) - 4, y - 8, 8, 8); c.fillStyle = '#f08a20'; c.fillRect(Math.round(x) - 3, y - 7, 6, 6); c.fillStyle = '#2a8a3a'; c.fillRect(Math.round(x), y - 9, 2, 2); break;
    default: c.fillStyle = '#f0f'; c.fillRect(Math.round(x) - 3, y - 6, 6, 6);
  }
}

function drawHeld(c: CanvasRenderingContext2D, w: WeaponId, x: number, y: number, f: 1 | -1, swing: number): void {
  const flip = f === -1;
  if (w === 'pistol') sprite(c, 'item_pistol', x + f * 9, y - 6, flip);
  else if (w === 'sledge') sprite(c, 'item_sledgehammer', x + f * 8, y - 2, flip, f * (swing > 0 ? 1.2 : -0.5));
  else if (w === 'cane') sprite(c, 'item_candy_cane', x + f * 8, y - 2, flip, f * (swing > 0 ? 1.2 : 0));
  else if (w === 'snowball') sprite(c, 'item_snowball', x + f * 9, y - 8, flip);
  else if (swing > 0) { c.fillStyle = '#f0c8a0'; c.fillRect(x + f * 8 - 1, y - 8, 3, 3); }
}

function drawPlayer(c: CanvasRenderingContext2D, p: DrawPlayer, camX: number, t: number, isMe: boolean): void {
  const x = Math.round(p.x - camX); const feet = GROUND_Y - Math.round(p.z);
  const col = PLAYER_COLORS[p.color % PLAYER_COLORS.length];
  // shadow + colour ring
  c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(x - 6, GROUND_Y - 1, 12, 2);
  c.fillStyle = col; c.fillRect(x - 5, GROUND_Y, 10, 1);
  const set: SetId | null = p.o && p.o === p.h ? p.o : null;
  const name = set ? (`player_${set === 'ginger' ? 'gingerbread' : set}` as const) : 'player_default';
  const run = p.z === 0 && Math.abs(Math.sin(t * 14 + p.id)) > 0.5 && (p as unknown as { moving?: boolean }).moving;
  const dy = run ? -1 : 0;
  c.save();
  if (p.hurtT > 0) c.globalAlpha = Math.floor(p.hurtT * 40) % 2 ? 0.4 : 1;
  const ok = sprite(c, name, x, feet + 1 + dy, p.f === -1);
  if (!ok) { c.fillStyle = col; c.fillRect(x - 5, feet - 22, 10, 22); }
  if (!set) {
    if (p.o) { c.fillStyle = SETS[p.o].color; c.fillRect(x - 4, feet - 9 + dy, 8, 5); c.fillStyle = '#000'; c.fillRect(x - 4, feet - 9 + dy, 8, 1); }
    if (p.h) { c.fillStyle = '#000'; c.fillRect(x - 6, feet - 25 + dy, 12, 5); c.fillStyle = SETS[p.h].color; c.fillRect(x - 5, feet - 24 + dy, 10, 3); }
  }
  c.restore();
  if (p.hurtT > 0) { c.fillStyle = 'rgba(255,40,40,0.55)'; c.fillRect(x - 5, feet - 20, 10, 18); }
  drawHeld(c, p.w, x, feet - 8 + dy, p.f, p.swingT);
  if (p.heal) { c.fillStyle = '#6cf06c'; c.fillRect(x - 1, feet - 30 - Math.floor(t * 8) % 3, 3, 1); c.fillRect(x, feet - 31 - Math.floor(t * 8) % 3, 1, 3); }
  if (p.search) txt(c, '...', x, feet - 28, '#ffe', 'center');
  // name + hp
  const label = isMe ? `${p.name}` : p.name;
  txt(c, label, x, feet - 31, col, 'center', 6);
  c.fillStyle = '#000'; c.fillRect(x - 8, feet - 29 + 0, 16, 3);
  c.fillStyle = '#3a0d12'; c.fillRect(x - 7, feet - 28, 14, 1);
  c.fillStyle = p.hp > 35 ? '#5ad25a' : '#e8453c'; c.fillRect(x - 7, feet - 28, Math.max(0, Math.round((14 * p.hp) / MAX_HP)), 1);
}

function drawPet(c: CanvasRenderingContext2D, p: PetView, camX: number, t: number): void {
  const x = Math.round(p.x - camX); const y = GROUND_Y - Math.round(p.z);
  c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(x - 5, GROUND_Y - 1, 10, 2);
  if (!sprite(c, 'pet_mini_reindeer', x, y + 1 - (Math.sin(t * 16) > 0.6 ? 1 : 0), p.f === -1)) { c.fillStyle = '#8a5a30'; c.fillRect(x - 6, y - 10, 12, 10); }
  c.fillStyle = '#000'; c.fillRect(x - 6, y - 16, 12, 2); c.fillStyle = '#e8453c'; c.fillRect(x - 5, y - 16, Math.round((10 * p.hp) / 33), 1);
}

function drawBase(c: CanvasRenderingContext2D, b: Snapshot['bases'][number], camX: number, f: Frame, t: number): void {
  const owner = f.roster.get(b.o);
  const col = PLAYER_COLORS[(owner?.color ?? 0) % PLAYER_COLORS.length];
  const x = Math.round(b.x - camX);
  // core: reinforced safe with a flag
  c.fillStyle = '#000'; c.fillRect(x - CORE_HW, GROUND_Y - 22, CORE_HW * 2, 22);
  c.fillStyle = '#5a6070'; c.fillRect(x - CORE_HW + 1, GROUND_Y - 21, CORE_HW * 2 - 2, 20);
  c.fillStyle = '#7a8296'; c.fillRect(x - CORE_HW + 1, GROUND_Y - 21, CORE_HW * 2 - 2, 3);
  c.fillStyle = col; c.fillRect(x - 6, GROUND_Y - 14, 12, 6);
  c.fillStyle = '#ffe566'; c.fillRect(x + 4, GROUND_Y - 12, 2, 2);
  c.fillStyle = '#d0d0d0'; c.fillRect(x, GROUND_Y - 40, 1, 19);
  c.fillStyle = col; const wave = Math.round(Math.sin(t * 4) * 1); c.fillRect(x + 1, GROUND_Y - 40, 11, 6 + wave);
  const hpw = Math.max(0, Math.round((20 * b.hp) / CORE_HP));
  c.fillStyle = '#000'; c.fillRect(x - 11, GROUND_Y - 44, 22, 3); c.fillStyle = '#e8453c'; c.fillRect(x - 10, GROUND_Y - 43, hpw, 1);
  for (const side of ['L', 'R'] as const) {
    const arr = side === 'L' ? b.L : b.R;
    arr.forEach((hp, i) => {
      if (hp <= 0) return;
      const x0 = side === 'L' ? b.x - CORE_HW - PLATE_W * (i + 1) : b.x + CORE_HW + PLATE_W * i;
      const px = Math.round(x0 - camX);
      c.fillStyle = '#20232e'; c.fillRect(px, GROUND_Y - PLATE_H, PLATE_W, PLATE_H);
      const shade = hp > PLATE_HP * 0.6 ? '#9aa3b5' : hp > PLATE_HP * 0.3 ? '#8a8a8a' : '#7a6a5a';
      c.fillStyle = shade; c.fillRect(px + 1, GROUND_Y - PLATE_H + 1, PLATE_W - 2, PLATE_H - 2);
      c.fillStyle = '#c8cfdc'; c.fillRect(px + 1, GROUND_Y - PLATE_H + 1, 1, PLATE_H - 2);
      c.fillStyle = '#4a4f5c'; c.fillRect(px + 3, GROUND_Y - PLATE_H + 4, 2, 2); c.fillRect(px + 3, GROUND_Y - 6, 2, 2); c.fillRect(px + 3, GROUND_Y - PLATE_H / 2, 2, 2);
      if (hp < PLATE_HP * 0.6) { c.fillStyle = '#20232e'; c.fillRect(px + 2, GROUND_Y - 24, 1, 6); c.fillRect(px + 3, GROUND_Y - 19, 2, 1); }
    });
  }
}

function elevDoorOpen(s: Snapshot['elev']): number {
  if (s.state === 'open') return Math.min(1, (ELEV_OPEN_TIME - s.timer) / 0.4);
  if (s.state === 'closing') return Math.max(0, s.timer / ELEV_CLOSE_TIME);
  return 0;
}

function drawShaft(c: CanvasRenderingContext2D, f: Frame, camX: number, floor: number): void {
  const e = f.snap.elev; const x = -camX;
  if (x < -SHAFT_W) return;
  const here = Math.abs(e.pos - floor) < 0.02;
  const open = here ? elevDoorOpen(e) : 0;
  const dw = 36; const dx = x + 10; const dy = GROUND_Y - 54;
  c.fillStyle = '#000'; c.fillRect(dx - 2, dy - 2, dw + 4, 56);
  c.fillStyle = open > 0 ? '#f4e6b0' : '#3a3f4f'; c.fillRect(dx, dy, dw, 54);
  if (open > 0) { c.fillStyle = '#d8c890'; c.fillRect(dx + 3, dy + 10, dw - 6, 44); }
  const half = (dw / 2) * (1 - open);
  c.fillStyle = '#8a92a6'; c.fillRect(dx, dy, half, 54); c.fillRect(dx + dw - half, dy, half, 54);
  c.fillStyle = '#6a7186'; c.fillRect(dx + half - 1, dy, 1, 54); c.fillRect(dx + dw - half, dy, 1, 54);
  // indicator
  c.fillStyle = '#000'; c.fillRect(dx + 8, dy - 14, 22, 10);
  const shown = Math.round(e.pos);
  txt(c, String(shown), dx + 19, dy - 6, '#ff9a30', 'center');
  txt(c, e.dir === 1 ? '▲' : e.dir === -1 ? '▼' : '', dx + 33, dy - 6, '#ff9a30', 'center', 6);
  // call button
  const called = e.calls.includes(floor);
  c.fillStyle = '#000'; c.fillRect(dx + dw + 4, GROUND_Y - 34, 6, 10);
  c.fillStyle = called ? '#ffcf30' : '#7a7f8f'; c.fillRect(dx + dw + 5, GROUND_Y - 33, 4, 4); c.fillRect(dx + dw + 5, GROUND_Y - 28, 4, 4);
}

function hearts(c: CanvasRenderingContext2D, x: number, y: number, hp: number): void {
  for (let i = 0; i < 8; i++) {
    const full = hp >= (i + 1) * 12.5 - 0.01; const half = !full && hp > i * 12.5;
    c.fillStyle = '#000'; c.fillRect(x + i * 9, y, 8, 7);
    c.fillStyle = full ? '#e8453c' : '#3a2530'; c.fillRect(x + i * 9 + 1, y + 1, 6, 5);
    if (half) { c.fillStyle = '#e8453c'; c.fillRect(x + i * 9 + 1, y + 1, 3, 5); }
    if (full) { c.fillStyle = '#ff8a85'; c.fillRect(x + i * 9 + 2, y + 2, 1, 1); }
  }
}

// ---------- scenes ----------
export function drawFrame(c: CanvasRenderingContext2D, f: Frame): void {
  const s = f.snap; const loc = s.view.loc;
  const shakeX = f.fx.shake > 0 ? Math.round((Math.random() - 0.5) * f.fx.shake) : 0;
  const shakeY = f.fx.shake > 0 ? Math.round((Math.random() - 0.5) * f.fx.shake) : 0;
  c.save(); c.translate(shakeX, shakeY);
  const camX = f.camX;
  if (loc[0] === 'c') drawCorridor(c, f, camX, Number(loc.slice(1)));
  else if (loc[0] === 'r') drawRoom(c, f, camX, loc);
  else drawCar(c, f);
  c.restore();
  drawHud(c, f);
}

function drawCorridor(c: CanvasRenderingContext2D, f: Frame, camX: number, floor: number): void {
  const bg = getCorridorBg();
  c.drawImage(bg, Math.round(camX), 0, VIEW_W, VIEW_H, 0, 0, VIEW_W, VIEW_H);
  // twinkling garland lights
  for (let x = SHAFT_W + 4; x < CORRIDOR_W; x += 12) {
    const sx = x - camX; if (sx < -2 || sx > VIEW_W) continue;
    const on = Math.floor(f.time * 2 + x / 12) % 3 !== 0;
    if (on) { c.fillStyle = ['#ffd84a', '#ff6a5a', '#6ab4ff', '#7ae07a'][(x / 12) % 4 | 0]; c.fillRect(Math.round(sx), 10 + Math.round(Math.sin((x - SHAFT_W - 4) / 8) * 2 + 2), 2, 2); }
  }
  DOOR_XS.forEach((dx, i) => {
    const sx = dx - camX; if (sx < -30 || sx > VIEW_W + 30) return;
    txt(c, `${floor}0${i + 1}`, Math.round(sx), GROUND_Y - 61, '#202020', 'center', 6);
  });
  drawShaft(c, f, camX, floor);
  txt(c, `ПОВЕРХ ${floor}`, VIEW_W / 2, 14, '#ffe08a', 'center', 8);
  for (const b of f.snap.bases) drawBase(c, b, camX, f, f.time);
  for (const it of f.snap.items) { const sx = it.x - camX; if (sx > -12 && sx < VIEW_W + 12) drawItem(c, it.k, sx, f.time); }
  drawEntities(c, f, camX);
}

function drawRoom(c: CanvasRenderingContext2D, f: Frame, camX: number, loc: string): void {
  const r = Number(loc.split('-')[1]);
  c.drawImage(getRoomBg(r), 0, 0);
  for (let x = 6; x < ROOM_W; x += 12) { if (Math.floor(f.time * 2 + x / 12) % 3) { c.fillStyle = ['#ffd84a', '#ff6a5a', '#6ab4ff', '#7ae07a'][(x / 12) % 4 | 0]; c.fillRect(x, 10 + Math.round(Math.sin(x / 8) * 2 + 2), 2, 2); } }
  for (const fu of f.snap.furn) {
    const x = fu.x; const dim = !fu.ready;
    c.fillStyle = '#000';
    if (fu.t === 'wardrobe') { c.fillRect(x - 13, GROUND_Y - 46, 26, 46); c.fillStyle = dim ? '#6a5a4a' : '#a0703c'; c.fillRect(x - 12, GROUND_Y - 45, 24, 44); c.fillStyle = '#00000044'; c.fillRect(x, GROUND_Y - 45, 1, 44); c.fillStyle = '#e0b84a'; c.fillRect(x - 3, GROUND_Y - 24, 2, 4); c.fillRect(x + 2, GROUND_Y - 24, 2, 4); }
    else if (fu.t === 'fridge') { c.fillRect(x - 11, GROUND_Y - 48, 22, 48); c.fillStyle = dim ? '#aab4bc' : '#eef4f8'; c.fillRect(x - 10, GROUND_Y - 47, 20, 46); c.fillStyle = '#9aa6b0'; c.fillRect(x - 10, GROUND_Y - 30, 20, 1); c.fillStyle = '#6a7480'; c.fillRect(x + 6, GROUND_Y - 42, 2, 8); c.fillRect(x + 6, GROUND_Y - 26, 2, 10); }
    else { c.fillRect(x - 11, GROUND_Y - 22, 22, 22); c.fillStyle = dim ? '#6a5a4a' : '#8a5a30'; c.fillRect(x - 10, GROUND_Y - 21, 20, 20); c.fillStyle = '#6a3d20'; c.fillRect(x - 8, GROUND_Y - 19, 16, 8); c.fillRect(x - 8, GROUND_Y - 9, 16, 7); c.fillStyle = '#e0b84a'; c.fillRect(x - 1, GROUND_Y - 16, 3, 2); c.fillRect(x - 1, GROUND_Y - 6, 3, 2); }
    if (fu.ready && Math.floor(f.time * 3) % 4 === 0) { c.fillStyle = '#fff'; c.fillRect(x + 8, GROUND_Y - 30, 1, 1); }
  }
  for (const it of f.snap.items) drawItem(c, it.k, it.x, f.time);
  drawEntities(c, f, 0);
  void camX;
}

function drawCar(c: CanvasRenderingContext2D, f: Frame): void {
  const e = f.snap.elev; const ox = (VIEW_W - CAR_W) / 2;
  const moving = e.state === 'moving';
  const sh = moving ? Math.round(Math.sin(f.time * 40)) : 0;
  c.fillStyle = '#0c0d14'; c.fillRect(0, 0, VIEW_W, VIEW_H);
  // shaft rails going by
  c.fillStyle = '#1a1c28';
  const off = moving ? (f.time * 160 * e.dir) % 20 : 0;
  for (let y = -20; y < VIEW_H + 20; y += 20) { c.fillRect(0, Math.round(y + off), ox - 4, 2); c.fillRect(ox + CAR_W + 4, Math.round(y + off), VIEW_W - ox - CAR_W, 2); }
  c.save(); c.translate(ox, sh);
  c.fillStyle = '#6a5a3a'; c.fillRect(0, 6, CAR_W, GROUND_Y - 6);
  wallpaper(c, 4, 10, CAR_W - 8, GROUND_Y - 14, '#8a7348', 'rgba(255,255,255,0.1)');
  c.fillStyle = '#b0b8c4'; c.fillRect(4, GROUND_Y - 44, CAR_W - 8, 2); // handrail
  c.fillStyle = '#3a3f4f'; c.fillRect(0, GROUND_Y, CAR_W, VIEW_H - GROUND_Y);
  c.fillStyle = '#4a5064'; c.fillRect(0, GROUND_Y, CAR_W, 1);
  garland(c, 4, CAR_W - 4, 12);
  c.fillStyle = '#fff4c0'; c.fillRect(CAR_W / 2 - 14, 8, 28, 3);
  // floor display
  c.fillStyle = '#000'; c.fillRect(CAR_W / 2 - 14, 18, 28, 14);
  txt(c, String(Math.round(e.pos)), CAR_W / 2 - 4, 29, '#ff9a30', 'center', 10);
  txt(c, e.dir === 1 ? '▲' : e.dir === -1 ? '▼' : '•', CAR_W / 2 + 8, 28, '#ff9a30', 'center', 8);
  // panel 3x3
  c.fillStyle = '#20232e'; c.fillRect(CAR_W - 40, 40, 34, 50);
  for (let i = 0; i < 9; i++) {
    const bx = CAR_W - 36 + (i % 3) * 10; const by = 74 - Math.floor(i / 3) * 14; const fl = i + 1;
    const lit = e.targets.includes(fl); const cur = Math.round(e.pos) === fl;
    c.fillStyle = '#000'; c.fillRect(bx, by, 9, 11);
    c.fillStyle = lit ? '#ffcf30' : cur ? '#7ae07a' : '#8a90a0'; c.fillRect(bx + 1, by + 1, 7, 9);
    txt(c, String(fl), bx + 4.5, by + 9, '#101010', 'center', 7);
  }
  // doors
  const open = elevDoorOpen(e); const dw = 44; const dx = 18;
  c.fillStyle = '#000'; c.fillRect(dx - 2, GROUND_Y - 62, dw + 4, 62);
  c.fillStyle = open > 0 ? '#f0e4b0' : '#3a3f4f'; c.fillRect(dx, GROUND_Y - 60, dw, 60);
  const half = (dw / 2) * (1 - open);
  c.fillStyle = '#9aa2b6'; c.fillRect(dx, GROUND_Y - 60, half, 60); c.fillRect(dx + dw - half, GROUND_Y - 60, half, 60);
  if (e.state === 'open') { c.fillStyle = '#000'; c.fillRect(dx + 8, GROUND_Y - 76, 28, 5); c.fillStyle = '#7ae07a'; c.fillRect(dx + 9, GROUND_Y - 75, Math.max(0, Math.round((26 * e.timer) / ELEV_OPEN_TIME)), 3); }
  c.restore();
  c.save(); c.translate(ox, sh);
  drawEntities(c, f, 0);
  c.restore();
}

function drawEntities(c: CanvasRenderingContext2D, f: Frame, camX: number): void {
  for (const p of f.pets) drawPet(c, p, camX, f.time);
  const sorted = [...f.players].sort((a, b) => a.z - b.z);
  for (const p of sorted) drawPlayer(c, p, camX, f.time, p.id === f.meId);
  for (const b of f.bullets) {
    const x = Math.round(b.x - camX); const y = GROUND_Y - Math.round(b.z);
    if (b.k === 'snowball') { c.fillStyle = '#fff'; c.fillRect(x - 1, y - 1, 3, 3); c.fillStyle = '#cfe8ff'; c.fillRect(x, y, 1, 1); }
    else { c.fillStyle = '#fff6b0'; c.fillRect(x - (b.d === 1 ? 4 : 0), y, 5, 1); c.fillStyle = '#ffd030'; c.fillRect(x - (b.d === 1 ? 8 : -3), y, 5, 1); }
  }
  f.fx.draw(c, camX);
}

function drawHud(c: CanvasRenderingContext2D, f: Frame): void {
  const s = f.snap; const y = s.you;
  // top-left: hearts, weapon, resources
  c.fillStyle = 'rgba(8,10,20,0.6)'; c.fillRect(2, 2, 84, 40);
  hearts(c, 5, 5, y.hp);
  const w = WEAPONS[y.cur];
  txt(c, `${w.name}${y.cur === 'pistol' ? ' ' + y.ammo : ''}`, 5, 22, '#ffe08a', 'left', 7);
  txt(c, `Брухт ${y.scrap}  Бинт ${y.bandage}`, 5, 30, '#d8d8e8', 'left', 6);
  txt(c, `Аптечка ${y.medkit}  Манд. ${y.mandarin}`, 5, 38, '#d8d8e8', 'left', 6);
  // base state
  const baseTxt = y.base.has ? `БАЗА ${Math.ceil(y.base.hp)}/${CORE_HP}  плит ${y.base.plates}` : (y.eliminated ? 'ВИБУВ' : s.prep > 0 || y.alive ? 'БАЗИ НЕМА: [E] постав на своєму поверсі' : 'БАЗИ НЕМА');
  txt(c, baseTxt, 5, VIEW_H - 6, y.base.has ? '#9ad4ff' : '#ff9a8a', 'left', 6);
  txt(c, `Твій поверх: ${y.floor}`, 5, VIEW_H - 14, '#8a90a8', 'left', 6);
  // set / ability
  if (y.set) {
    const ability = SETS[y.set].ability;
    const cd = y.ability > 0 ? ` ${Math.ceil(y.ability)}c` : y.ability === 0 ? ' [Q]' : '';
    txt(c, `Сет: ${SETS[y.set].name} — ${ability}${cd}`, 5, VIEW_H - 22, SETS[y.set].color, 'left', 6);
  } else if (y.o || y.h) txt(c, `Збери 2 предмети одного сету${y.o ? ' (є ' + SETS[y.o].name + ')' : ''}`, 5, VIEW_H - 22, '#c8c8d8', 'left', 6);
  // roster top-right
  let ry = 4;
  for (const [id, st] of s.status) {
    const r = f.roster.get(id); if (!r) continue;
    c.fillStyle = 'rgba(8,10,20,0.6)'; c.fillRect(VIEW_W - 84, ry - 1, 82, 9);
    c.fillStyle = PLAYER_COLORS[r.color % 8]; c.fillRect(VIEW_W - 82, ry + 1, 5, 5);
    const label = st === 0 ? '✕' : st === 1 ? '■' : st === 2 ? '□' : '…';
    txt(c, `${r.name.slice(0, 10)} ${label}`, VIEW_W - 74, ry + 6, st === 0 ? '#707080' : '#fff', 'left', 6);
    ry += 9;
  }
  // timers / banners
  if (s.prep > 0) txt(c, `ПІДГОТОВКА ${s.prep}c: бої вимкнені, постав базу`, VIEW_W / 2, 26, '#9affc0', 'center', 7);
  if (y.alarm > 0 && Math.floor(f.time * 4) % 2) txt(c, "!!! ПО ТВОЇЙ БАЗІ Б'ЮТЬ !!!", VIEW_W / 2, 36, '#ff5050', 'center', 8);
  if (f.hint) txt(c, f.hint, VIEW_W / 2, GROUND_Y - 74, '#fff6b0', 'center', 8);
  if (y.search > 0) {
    const k = 1 - y.search / y.searchMax; c.fillStyle = '#000'; c.fillRect(VIEW_W / 2 - 22, 60, 44, 6); c.fillStyle = '#ffe08a'; c.fillRect(VIEW_W / 2 - 21, 61, Math.round(42 * k), 4);
    txt(c, 'Обшук...', VIEW_W / 2, 58, '#fff', 'center', 6);
  }
  if (!y.alive) {
    c.fillStyle = 'rgba(40,0,0,0.35)'; c.fillRect(0, 0, VIEW_W, VIEW_H);
    if (y.eliminated) txt(c, 'ТЕБЕ ВИБИТО. Дивишся як глядач', VIEW_W / 2, 90, '#ff9a8a', 'center', 9);
    else txt(c, `Ти загинув. Респавн через ${Math.ceil(y.respawn)}c`, VIEW_W / 2, 90, '#ffd0c0', 'center', 9);
    if (s.view.spec !== null) txt(c, `Спостерігаєш: ${f.roster.get(s.view.spec)?.name ?? '?'}`, VIEW_W / 2, 102, '#fff', 'center', 7);
  }
  if (f.banner) { c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(0, 70, VIEW_W, 30); txt(c, f.banner, VIEW_W / 2, 90, '#ffe08a', 'center', 12); }
  void ITEM_NAMES; void FLOORS; void ROOM_EXIT_X;
}
