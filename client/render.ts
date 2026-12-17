import {
  AMMO_MAX, BOT_BAR, CAR_W, CORE_HP, CORE_HW, CORRIDOR_W, DOOR_HW, DOOR_XS, ELEV_CLOSE_TIME, ELEV_OPEN_TIME, FURN_DEF, GROUND_Y, ITEM_MAX,
  MAX_FORT, MAX_HP, PLAYER_COLORS, ROOM_DOOR_HW, ROOM_DOOR_X, ROOM_W, SETS, SHAFT_W, STAM_MAX, TEAM_COLORS, TOP_BAR, VIEW_H, VIEW_W, WEAPONS, WORLD_H,
  parseSetPiece,
} from '../shared/constants.ts';
import type { SetId, WeaponId } from '../shared/constants.ts';
import type { BulletView, ItemView, PetView, PlayerView, Snapshot } from '../shared/protocol.ts';
import { THEME_INFO } from '../shared/content.ts';
import type { Theme } from '../shared/content.ts';
import { drawIcon, drawNade, drawStatusIcons, drawTrap, rarityGlow } from './icons.ts';
import { drawHud2, drawLighting } from './lighting.ts';
import { Fx } from './fx.ts';
import { sprites } from './sprites.ts';
import { wtext } from './text.ts';

export interface DrawPlayer extends PlayerView { name: string; color: number; swingT: number; hurtT: number; moving?: boolean; phase: number; speed: number; team: number }
export interface Frame {
  snap: Snapshot; players: DrawPlayer[]; pets: PetView[]; bullets: BulletView[]; items: ItemView[];
  meId: number; camX: number; time: number; fx: Fx; roster: Map<number, { name: string; color: number; floor: number; team: number }>;
  hint: string; banner: string; floors: number; elevPos: number;
}

/** Textures are pre-rendered at TEX x the logical resolution; sprites are drawn at 1/TEX of their pixel size. */
const TEX = 2;
const WALL = ['#3d5a45', '#4a4f7a', '#6a4a52', '#4a6a6a', '#6a5a3a'];
const q2 = (v: number): number => Math.round(v * 2) / 2; // snap to half a unit = one texture pixel

function mkCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const cv = document.createElement('canvas'); cv.width = w * TEX; cv.height = h * TEX;
  const c = cv.getContext('2d')!; c.imageSmoothingEnabled = false; c.scale(TEX, TEX); return [cv, c];
}

const rect = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, col: string): void => { c.fillStyle = col; c.fillRect(x, y, w, h); };
const vgrad = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, top: string, bot: string, steps = 12): void => {
  const t = parseInt(top.slice(1), 16); const b = parseInt(bot.slice(1), 16);
  for (let i = 0; i < steps; i++) {
    const k = i / (steps - 1);
    const mix = (s: number): number => Math.round(((t >> s) & 255) * (1 - k) + ((b >> s) & 255) * k);
    rect(c, x, y + (h * i) / steps, w, h / steps + 0.5, `rgb(${mix(16)},${mix(8)},${mix(0)})`);
  }
};

// ---------- pre-rendered backgrounds (2x texture resolution) ----------
let corridorBg: HTMLCanvasElement | null = null;
let roofBg: HTMLCanvasElement | null = null;
const roomBg: Record<number, HTMLCanvasElement> = {};

function wallpaper(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, base: string, dot: string): void {
  rect(c, x, y, w, h, base);
  c.fillStyle = dot;
  for (let yy = y + 2; yy < y + h; yy += 6) for (let xx = x + ((Math.round(yy / 6) % 2) ? 1.5 : 4.5); xx < x + w; xx += 6) { c.fillRect(xx, yy, 1, 0.5); c.fillRect(xx + 0.5, yy - 0.5, 0.5, 1.5); }
}

function garland(c: CanvasRenderingContext2D, x0: number, x1: number, y: number): void {
  const cols = ['#e8453c', '#f0c030', '#3c8de8', '#4cc24f'];
  for (let x = x0; x < x1; x += 0.5) {
    const yy = y + Math.sin((x - x0) / 8) * 2 + 2;
    rect(c, x, yy, 0.5, 1.5, '#1f5a2c'); rect(c, x, yy + 1, 0.5, 0.5, '#2f7a3c');
    if (Math.round((x - x0) * 2) % 24 === 0) { rect(c, x, yy + 1.5, 1.5, 1.5, cols[(((x - x0) / 12) | 0) % 4]); rect(c, x, yy + 1.5, 0.5, 0.5, '#ffffff88'); }
  }
}

function snowFlakes(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, n: number): void {
  for (let i = 0; i < n; i++) rect(c, x + ((i * 37) % w), y + ((i * 17) % h), 0.5, 0.5, '#ffffffcc');
}

function door(c: CanvasRenderingContext2D, dx: number, w: number, hh: number, num: string | null): void {
  const top = GROUND_Y - hh;
  rect(c, dx - w - 2, top - 2, w * 2 + 4, hh + 2, '#241509');
  rect(c, dx - w - 1, top - 1, w * 2 + 2, hh + 1, '#4a2c16');
  vgrad(c, dx - w, top, w * 2, hh, '#8a5630', '#6a4020', 8);
  // panels with bevel
  const pw = w - 3;
  for (const px of [dx - w + 2, dx + 1]) for (const [py, ph] of [[top + 4, hh * 0.4], [top + hh * 0.5, hh * 0.44]] as const) {
    rect(c, px, py, pw, ph, '#5a3419'); rect(c, px + 0.5, py + 0.5, pw - 1, ph - 1, '#744622'); rect(c, px + 0.5, py + 0.5, pw - 1, 0.5, '#9a6638');
  }
  rect(c, dx + w - 5, GROUND_Y - hh * 0.5, 2.5, 2.5, '#e0b84a'); rect(c, dx + w - 5, GROUND_Y - hh * 0.5, 1, 1, '#fff2a0');
  if (num) {
    rect(c, dx - 8, top - 9, 16, 7, '#c8c8c8'); rect(c, dx - 7.5, top - 8.5, 15, 6, '#e8e8e8');
  }
  // wreath
  const wy = top + hh * 0.18;
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; rect(c, dx + Math.cos(a) * 4 - 0.5, wy + Math.sin(a) * 4 - 0.5, 1.5, 1.5, i % 2 ? '#1f6a2c' : '#2a8a3a'); }
  rect(c, dx - 1.5, wy + 3.5, 3, 2, '#e8453c');
}

function getCorridorBg(): HTMLCanvasElement {
  if (corridorBg) return corridorBg;
  const [cv, c] = mkCanvas(CORRIDOR_W, WORLD_H);
  rect(c, 0, 0, CORRIDOR_W, WORLD_H, '#20243a');
  wallpaper(c, 0, 0, CORRIDOR_W, GROUND_Y - 22, '#3d5a45', '#4f7358');
  // wainscot
  vgrad(c, 0, GROUND_Y - 22, CORRIDOR_W, 22, '#34503c', '#27402e', 6);
  rect(c, 0, GROUND_Y - 22, CORRIDOR_W, 1, '#1d2e22'); rect(c, 0, GROUND_Y - 21, CORRIDOR_W, 0.5, '#5a7a62');
  for (let x = 8; x < CORRIDOR_W; x += 24) { rect(c, x, GROUND_Y - 18, 16, 13, '#2c4633'); rect(c, x + 0.5, GROUND_Y - 17.5, 15, 0.5, '#3f6048'); rect(c, x + 0.5, GROUND_Y - 6, 15, 0.5, '#1d2e22'); }
  // floor: tiles
  rect(c, 0, GROUND_Y, CORRIDOR_W, WORLD_H - GROUND_Y, '#6b4a35');
  for (let x = 0; x < CORRIDOR_W; x += 20) for (let y = GROUND_Y; y < WORLD_H; y += 10) {
    const alt = ((x / 20 + (y - GROUND_Y) / 10) | 0) % 2;
    rect(c, x, y, 20, 10, alt ? '#6b4a35' : '#745038'); rect(c, x, y, 20, 0.5, '#8a6448'); rect(c, x, y, 0.5, 10, '#5a3d2b');
  }
  rect(c, 0, GROUND_Y, CORRIDOR_W, 1, '#9a7452'); rect(c, 0, GROUND_Y - 1, CORRIDOR_W, 1, '#2a1c12');
  // runner carpet
  rect(c, SHAFT_W + 6, GROUND_Y + 3, CORRIDOR_W - SHAFT_W - 12, 7, '#7a2a30'); rect(c, SHAFT_W + 6, GROUND_Y + 3, CORRIDOR_W - SHAFT_W - 12, 0.5, '#a04048');
  for (let x = SHAFT_W + 10; x < CORRIDOR_W - 10; x += 8) rect(c, x, GROUND_Y + 6, 3, 0.5, '#d8b060');
  garland(c, SHAFT_W + 4, CORRIDOR_W, 6);
  // ceiling lamps with glow
  for (let x = 130; x < CORRIDOR_W; x += 260) {
    rect(c, x - 1, 0, 0.5, 14, '#14161f'); rect(c, x + 21, 0, 0.5, 14, '#14161f');
    rect(c, x, 14, 22, 3, '#c8aa4a'); rect(c, x + 1, 14.5, 20, 2, '#f5d96b'); rect(c, x + 3, 14.5, 16, 1, '#fff4b0');
    c.fillStyle = 'rgba(255,230,140,0.06)'; c.fillRect(x - 20, 17, 62, 30);
  }
  // posters between the doors
  for (let i = 0; i < DOOR_XS.length - 1; i++) {
    const px = (DOOR_XS[i] + DOOR_XS[i + 1]) / 2 - 11;
    rect(c, px, 30, 22, 28, '#1a1410'); rect(c, px + 1, 31, 20, 26, ['#e8d8a0', '#a8c8e8', '#e8b8b8', '#b8e0b8'][i % 4]);
    rect(c, px + 4, 35, 14, 9, ['#c8202a', '#2a5a9a', '#2a8a3a', '#c8a030'][i % 4]); rect(c, px + 4, 48, 14, 1, '#3a3a3a'); rect(c, px + 4, 51, 9, 1, '#3a3a3a');
  }
  DOOR_XS.forEach((dx) => door(c, dx, DOOR_HW, 58, 'n'));
  // shaft frame
  rect(c, 0, 0, SHAFT_W, GROUND_Y, '#14161f');
  rect(c, SHAFT_W - 2, 0, 2, GROUND_Y, '#2b2f40'); rect(c, SHAFT_W - 2, 0, 0.5, GROUND_Y, '#4a5068');
  for (let y = 4; y < GROUND_Y; y += 10) { rect(c, 2, y, 2, 2, '#3a3f55'); rect(c, SHAFT_W - 6, y, 2, 2, '#3a3f55'); rect(c, 2, y, 2, 0.5, '#5a6078'); }
  corridorBg = cv;
  return cv;
}

function getRoofBg(): HTMLCanvasElement {
  if (roofBg) return roofBg;
  const [cv, c] = mkCanvas(CORRIDOR_W, WORLD_H);
  vgrad(c, 0, 0, CORRIDOR_W, GROUND_Y, '#070a1c', '#27365f', 16);
  for (let i = 0; i < 260; i++) { const x = (i * 97) % CORRIDOR_W; const y = (i * 53) % 70; rect(c, x, y, i % 5 === 0 ? 1 : 0.5, i % 5 === 0 ? 1 : 0.5, i % 3 ? '#ffffffaa' : '#ffe9a0'); }
  // moon
  c.fillStyle = '#f4f0d8'; c.beginPath(); c.arc(900, 26, 9, 0, 7); c.fill(); c.fillStyle = '#0d1230'; c.beginPath(); c.arc(904, 24, 8, 0, 7); c.fill();
  // far skyline
  for (let x = 60; x < CORRIDOR_W; x += 46) { const h = 14 + ((x * 7) % 30); rect(c, x, GROUND_Y - 6 - h, 30, h + 6, '#0e1330'); for (let k = 0; k < 6; k++) if ((x + k * 13) % 3) rect(c, x + 4 + (k % 3) * 8, GROUND_Y - h + Math.floor(k / 3) * 8, 3, 3, '#f0d070'); }
  // roof floor with snow
  rect(c, 0, GROUND_Y, CORRIDOR_W, WORLD_H - GROUND_Y, '#3a3f4c');
  for (let x = 0; x < CORRIDOR_W; x += 16) rect(c, x, GROUND_Y, 0.5, WORLD_H - GROUND_Y, '#2e323d');
  rect(c, 0, GROUND_Y - 1, CORRIDOR_W, 2, '#e8f0ff'); rect(c, 0, GROUND_Y + 1, CORRIDOR_W, 1, '#aab8d0');
  for (let x = 0; x < CORRIDOR_W; x += 10) rect(c, x, GROUND_Y - 2 - ((x * 7) % 3) * 0.5, 7, 1.5, '#ffffff');
  // railing
  for (let x = SHAFT_W + 20; x < CORRIDOR_W; x += 14) rect(c, x, GROUND_Y - 22, 1, 22, '#8a92a6');
  rect(c, SHAFT_W + 20, GROUND_Y - 22, CORRIDOR_W, 1.5, '#aab2c6'); rect(c, SHAFT_W + 20, GROUND_Y - 11, CORRIDOR_W, 1, '#8a92a6');
  // vents and antennas
  for (let x = 220; x < CORRIDOR_W; x += 310) { rect(c, x, GROUND_Y - 30, 20, 30, '#4a505e'); rect(c, x - 2, GROUND_Y - 34, 24, 5, '#5a6070'); rect(c, x + 3, GROUND_Y - 24, 14, 2, '#2e323d'); rect(c, x + 3, GROUND_Y - 18, 14, 2, '#2e323d'); }
  for (let x = 380; x < CORRIDOR_W; x += 470) { rect(c, x, GROUND_Y - 58, 1, 58, '#8a92a6'); rect(c, x - 8, GROUND_Y - 50, 17, 1, '#8a92a6'); rect(c, x - 5, GROUND_Y - 42, 11, 1, '#8a92a6'); rect(c, x - 1, GROUND_Y - 60, 3, 3, '#e8453c'); }
  garland(c, SHAFT_W + 24, CORRIDOR_W, 40);
  rect(c, 0, 0, SHAFT_W, GROUND_Y, '#14161f'); rect(c, SHAFT_W - 2, 0, 2, GROUND_Y, '#2b2f40');
  for (let y = 4; y < GROUND_Y; y += 10) { rect(c, 2, y, 2, 2, '#3a3f55'); rect(c, SHAFT_W - 6, y, 2, 2, '#3a3f55'); }
  roofBg = cv;
  return cv;
}

/** Wall decor that tells the apartment's theme apart. */
function themeDecor(c: CanvasRenderingContext2D, theme: Theme): void {
  const plate = THEME_INFO[theme].plate;
  if (theme === 'plain') return;
  rect(c, 196, 8, 88, 9, '#000'); rect(c, 197, 9, 86, 7, plate);
  const label = THEME_INFO[theme].name;
  c.save(); c.fillStyle = '#101018'; c.font = '5px sans-serif'; c.textAlign = 'center'; c.fillText(label, 240, 14.3); c.restore();
  if (theme === 'granny') { for (const x of [100, 380]) { rect(c, x, 24, 22, 16, '#3a2418'); rect(c, x + 1, 25, 20, 14, '#e8d8c0'); rect(c, x + 8, 28, 6, 6, '#d06070'); } rect(c, 330, 70, 40, 3, '#e8e0c0'); }
  if (theme === 'student') { rect(c, 330, 22, 30, 20, '#e8e8e8'); rect(c, 332, 24, 26, 16, '#6ae0d0'); rect(c, 12, 22, 24, 30, '#c84a3a'); rect(c, 14, 26, 20, 2, '#fff'); rect(c, 14, 32, 14, 2, '#fff'); }
  if (theme === 'master') { for (let i = 0; i < 6; i++) { rect(c, 380 + i * 8, 22, 1.5, 14, '#aab0b8'); rect(c, 379 + i * 8, 36, 3.5, 4, '#c83030'); } rect(c, 360, 44, 70, 2, '#6a4a2a'); }
  if (theme === 'hunter') { rect(c, 410, 20, 24, 12, '#6a4a2a'); rect(c, 404, 22, 8, 3, '#e8e0c0'); rect(c, 434, 22, 8, 3, '#e8e0c0'); rect(c, 416, 32, 12, 5, '#8a6a3a'); rect(c, 30, 24, 28, 3, '#7a4a20'); rect(c, 32, 27, 24, 2, '#2a2a30'); }
  if (theme === 'fuse') { for (let i = 0; i < 3; i++) { rect(c, 20 + i * 10, 26, 8, 18, '#2a2a30'); rect(c, 21 + i * 10, 27, 6, 3, '#ffe030'); } rect(c, 440, 20, 3, 40, '#ffe030'); rect(c, 446, 20, 3, 40, '#ff5030'); }
}

function getRoomBg(r: number, theme: Theme = 'plain'): HTMLCanvasElement {
  const key = `${r}:${theme}`;
  if (roomBg[key as unknown as number]) return roomBg[key as unknown as number];
  const [cv, c] = mkCanvas(ROOM_W, WORLD_H);
  rect(c, 0, 0, ROOM_W, WORLD_H, '#16182a');
  wallpaper(c, 0, 0, ROOM_W, GROUND_Y, theme === 'plain' ? WALL[r % WALL.length] : THEME_INFO[theme].wall, THEME_INFO[theme].dot);
  vgrad(c, 0, GROUND_Y - 24, ROOM_W, 24, '#00000022', '#00000055', 6);
  rect(c, 0, GROUND_Y - 24, ROOM_W, 1, '#00000066'); rect(c, 0, GROUND_Y - 23, ROOM_W, 0.5, '#ffffff22');
  // parquet
  rect(c, 0, GROUND_Y, ROOM_W, WORLD_H - GROUND_Y, '#7a5a3a');
  for (let y = GROUND_Y; y < WORLD_H; y += 5) { rect(c, 0, y, ROOM_W, 0.5, '#684c30'); for (let x = ((y / 5) % 2) * 15; x < ROOM_W; x += 30) rect(c, x, y, 0.5, 5, '#684c30'); }
  rect(c, 0, GROUND_Y, ROOM_W, 1, '#9a7452'); rect(c, 0, GROUND_Y - 1, ROOM_W, 1, '#2a1c12');
  rect(c, 140, GROUND_Y + 4, 200, 12, '#5a2a3a'); rect(c, 140, GROUND_Y + 4, 200, 0.5, '#8a4a5a'); rect(c, 142, GROUND_Y + 6, 196, 8, '#6a3446');
  garland(c, 0, ROOM_W, 6);
  // windows with snow, both sides
  for (const wx of [92, 372]) {
    rect(c, wx - 1, 19, 38, 36, '#cfc6b2'); rect(c, wx, 20, 36, 34, '#e8e0d0'); rect(c, wx + 2, 22, 32, 30, '#16203a');
    vgrad(c, wx + 2, 22, 32, 30, '#0e1736', '#2a3a66', 8);
    snowFlakes(c, wx + 3, 23, 30, 27, 16);
    rect(c, wx + 17.5, 22, 1, 30, '#e8e0d0'); rect(c, wx + 2, 36.5, 32, 1, '#e8e0d0'); rect(c, wx - 2, 53, 40, 3, '#dde7f2');
    rect(c, wx + 2, 22, 32, 0.5, '#ffffff33');
  }
  // central door
  door(c, ROOM_DOOR_X, ROOM_DOOR_HW, 56, null);
  // clock and pictures
  c.fillStyle = '#e8e0c8'; c.beginPath(); c.arc(ROOM_DOOR_X, 22, 7, 0, 7); c.fill(); c.strokeStyle = '#3a2a1a'; c.lineWidth = 1; c.stroke();
  rect(c, ROOM_DOOR_X - 0.5, 17, 1, 5, '#222'); rect(c, ROOM_DOOR_X, 21.5, 4, 1, '#222');
  for (const [px, col] of [[160, '#a8c8e8'], [316, '#e8b8b8'], [440, '#b8e0b8']] as const) { rect(c, px, 26, 18, 14, '#2a1a10'); rect(c, px + 1, 27, 16, 12, col); rect(c, px + 4, 32, 10, 7, '#2a5a3a'); }
  // stockings
  for (const sx of [52, 466]) { rect(c, sx, 26, 8, 12, '#c8202a'); rect(c, sx, 36, 12, 4, '#c8202a'); rect(c, sx, 26, 8, 3, '#fff'); rect(c, sx, 29, 8, 0.5, '#8a1018'); }
  themeDecor(c, theme);
  cv.dataset.ok = '1';
  roomBg[key as unknown as number] = cv;
  return cv;
}

// ---------- drawing helpers ----------
/** Sprites are authored at 2x; one texel is half a world unit. Anchor: bottom centre. */
function sprite(c: CanvasRenderingContext2D, name: keyof typeof sprites, x: number, y: number, flip = false, rot = 0, scale = 1): boolean {
  const img = sprites[name]; if (!img) return false;
  c.save(); c.translate(q2(x), q2(y));
  if (flip) c.scale(-1, 1);
  if (rot) c.rotate(rot);
  const w = (img.width / TEX) * scale; const h = (img.height / TEX) * scale;
  c.drawImage(img, -w / 2, -h, w, h);
  c.restore(); return true;
}

function setPieceIcon(c: CanvasRenderingContext2D, set: SetId, slot: 'outfit' | 'hat', x: number, y: number): void {
  const col = SETS[set].color;
  if (slot === 'outfit') { rect(c, x - 5, y - 11, 10, 10, '#000'); rect(c, x - 4.5, y - 10.5, 9, 9, col); rect(c, x - 4.5, y - 10.5, 9, 1, '#ffffff55'); rect(c, x - 4.5, y - 6, 9, 1, '#fff'); rect(c, x - 0.5, y - 10.5, 1, 9, '#00000033'); }
  else { rect(c, x - 5, y - 9, 10, 8, '#000'); rect(c, x - 4.5, y - 8.5, 9, 7, col); rect(c, x - 4.5, y - 8.5, 9, 1, '#ffffff55'); rect(c, x - 1.5, y - 11.5, 3, 3, '#fff'); }
}

function drawItem(c: CanvasRenderingContext2D, k: string, x: number, z: number, t: number, scale = 1, floorY = GROUND_Y): void {
  const bob = z > 0.5 ? 0 : Math.sin(t * 3 + x) * 0.5;
  const y = floorY - 1 - z + bob;
  const sx = q2(x);
  const set = parseSetPiece(k);
  if (set) {
    c.fillStyle = 'rgba(255,255,255,0.22)'; c.fillRect(sx - 7, y - 0.5, 14, 1.5);
    setPieceIcon(c, set.set, set.slot, sx, y);
    if (z < 1 && Math.floor(t * 4 + x) % 4 === 0) rect(c, sx + 5, y - 13, 1, 1, '#fff');
    return;
  }
  if (z < 1) rarityGlow(c, k, sx, y, t);
  if (z < 1 && k === 'airdrop') { c.fillStyle = 'rgba(255,255,255,0.18)'; c.fillRect(sx - 9, y - 0.5, 18, 1.5); }
  const map: Record<string, keyof typeof sprites> = {
    scrap: 'item_scrap', medkit: 'item_medkit', pistol: 'item_pistol', sledge: 'item_sledgehammer', gift: 'item_gift',
    bandage: 'item_bandage', mandarin: 'item_mandarin', ammo: 'item_ammo', airdrop: 'item_airdrop',
  };
  const name = map[k];
  if (name && sprite(c, name, sx, y, false, 0, scale)) return;
  if (drawIcon(c, k, sx, y, scale)) return;
  rect(c, sx - 3, y - 6, 6, 6, '#f0f');
}

function drawHeld(c: CanvasRenderingContext2D, w: WeaponId, x: number, y: number, f: 1 | -1, swing: number): void {
  const flip = f === -1;
  if (w === 'pistol') sprite(c, 'item_pistol', x + f * 9, y - 6, flip);
  else if (w === 'sledge') sprite(c, 'item_sledgehammer', x + f * 8, y - 2, flip, f * (swing > 0 ? 1.2 : -0.5));
  else if (w === 'cane') sprite(c, 'item_candy_cane', x + f * 8, y - 2, flip, f * (swing > 0 ? 1.2 : 0));
  else if (w === 'snowball') sprite(c, 'item_snowball', x + f * 9, y - 8, flip);
  else if (w === 'shotgun' || w === 'crowbar' || w === 'pan' || w === 'poker' || w === 'extinguisher') {
    c.save(); c.translate(x, y - 2); c.scale(f, 1); c.rotate(swing > 0 ? -0.9 : 0); drawIcon(c, w, 9, 0, 1); c.restore();
  }
  else if (swing > 0) { rect(c, x + f * 8 - 1.5, y - 8, 3, 3, '#f0c8a0'); rect(c, x + f * 8 - 1.5, y - 8, 3, 0.5, '#fff4e0'); }
}

function drawPlayer(c: CanvasRenderingContext2D, p: DrawPlayer, camX: number, t: number): void {
  const x = q2(p.x - camX); const feet = GROUND_Y - p.z;
  const col = PLAYER_COLORS[p.color % PLAYER_COLORS.length];
  c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(x - 6, GROUND_Y - 1, 12, 2);
  rect(c, x - 5, GROUND_Y, 10, 1, p.team >= 0 ? TEAM_COLORS[p.team % 2] : col);
  if (p.team >= 0) rect(c, x - 6, GROUND_Y + 1, 12, 0.5, TEAM_COLORS[p.team % 2]);
  const set: SetId | null = p.o && p.o === p.h ? p.o : null;
  const name = set ? (`player_${set === 'ginger' ? 'gingerbread' : set}` as const) : 'player_default';
  // walking: sway and lean driven by the distance walked and the smoothed speed. The body never hops up and down.
  const amp = Math.min(1.4, p.speed / 70);
  const sway = Math.sin(p.phase * 0.42) * 0.07 * amp + p.f * 0.05 * amp;
  c.save();
  if (p.hurtT > 0) c.globalAlpha = Math.floor(p.hurtT * 40) % 2 ? 0.4 : 1;
  c.translate(x, feet); c.rotate(sway); c.translate(-x, -feet);
  const ok = sprite(c, name, x, feet + 0.5, p.f === -1);
  if (!ok) rect(c, x - 5, feet - 22, 10, 22, col);
  if (!set) {
    if (p.o) { rect(c, x - 4, feet - 9, 8, 5, SETS[p.o].color); rect(c, x - 4, feet - 9, 8, 1, '#000'); }
    if (p.h) { rect(c, x - 6, feet - 25, 12, 5, '#000'); rect(c, x - 5, feet - 24, 10, 3, SETS[p.h].color); }
  }
  drawHeld(c, p.w, x, feet - 8, p.f, p.swingT);
  c.restore();
  if (p.hurtT > 0) { c.fillStyle = 'rgba(255,40,40,0.5)'; c.fillRect(x - 5, feet - 20, 10, 18); }
  if (p.heal) { const b = Math.floor(t * 8) % 3; rect(c, x - 1, feet - 30 - b, 3, 1, '#6cf06c'); rect(c, x, feet - 31 - b, 1, 3, '#6cf06c'); }
  if (p.search) wtext(c, '...', x, feet - 28, '#ffe', 'center', 7);
  // name + hp
  wtext(c, p.name, x, feet - 31.5, col, 'center', 4.5);
  if (p.st.length) drawStatusIcons(c, p.st, x, feet - 38);
  rect(c, x - 8, feet - 29, 16, 3, '#000'); rect(c, x - 7.5, feet - 28.5, 15, 2, '#3a0d12');
  rect(c, x - 7.5, feet - 28.5, Math.max(0, (15 * p.hp) / MAX_HP), 2, p.hp > 35 ? '#5ad25a' : '#e8453c');
}

function drawPet(c: CanvasRenderingContext2D, p: PetView, camX: number, t: number): void {
  const x = q2(p.x - camX);
  c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(x - 5, GROUND_Y - 1, 10, 2);
  if (!sprite(c, 'pet_mini_reindeer', x, GROUND_Y + 0.5 - (Math.sin(t * 16) > 0.6 ? 0.5 : 0), p.f === -1)) rect(c, x - 6, GROUND_Y - 10, 12, 10, '#8a5a30');
  rect(c, x - 6, GROUND_Y - 17, 12, 2.5, '#000'); rect(c, x - 5.5, GROUND_Y - 16.5, (11 * p.hp) / 33, 1.5, '#e8453c');
}

/** The core: a safe that looks tougher the more scrap was invested (no extra objects, only the look changes). */
function drawBase(c: CanvasRenderingContext2D, b: Snapshot['bases'][number], camX: number, f: Frame, t: number): void {
  const owner = f.roster.get(b.o);
  const col = PLAYER_COLORS[(owner?.color ?? 0) % PLAYER_COLORS.length];
  const x = q2(b.x - camX); const g = GROUND_Y; const L = b.lvl;
  // reinforced back wall
  if (L >= 3) { rect(c, x - CORE_HW - 5, g - 30, CORE_HW * 2 + 10, 30, '#2a2e3a'); rect(c, x - CORE_HW - 4.5, g - 29.5, CORE_HW * 2 + 9, 29, '#3a4050'); for (let i = 0; i < 4; i++) rect(c, x - CORE_HW - 3, g - 27 + i * 7, CORE_HW * 2 + 6, 0.5, '#20232e'); }
  const w = CORE_HW + Math.min(L, 6) * 0.5;
  rect(c, x - w - 1, g - 23, w * 2 + 2, 23, '#000');
  vgrad(c, x - w, g - 22, w * 2, 22, L >= 5 ? '#8a94aa' : '#7a8296', L >= 5 ? '#4a5266' : '#4a5060', 6);
  rect(c, x - w, g - 22, w * 2, 0.5, '#c8d0e0');
  rect(c, x - 6, g - 14, 12, 6, col); rect(c, x - 6, g - 14, 12, 0.5, '#ffffff66');
  rect(c, x + 4, g - 12, 2, 2, '#ffe566');
  if (L >= 1) { rect(c, x - w, g - 17, w * 2, 1, '#2a2e3a'); rect(c, x - w, g - 6, w * 2, 1, '#2a2e3a'); }
  if (L >= 2) for (const [rx, ry] of [[-w + 1, -21], [w - 2.5, -21], [-w + 1, -3], [w - 2.5, -3]] as const) rect(c, x + rx, g + ry, 1.5, 1.5, '#e8e0a0');
  if (L >= 4) { const on = Math.floor(t * 3) % 2; rect(c, x - 1.5, g - 26, 3, 3, on ? '#ff4030' : '#802018'); }
  if (L >= 5) for (let i = 0; i < 8; i++) { rect(c, x - w + i * (w / 4), g - 24 - (i % 2), 0.5, 1.5, '#c8c8d0'); rect(c, x - w + i * (w / 4) - 0.5, g - 23, 1.5, 0.5, '#c8c8d0'); }
  if (L >= 7) { c.fillStyle = `rgba(120,200,255,${0.1 + Math.sin(t * 3) * 0.04})`; c.fillRect(x - w - 3, g - 28, w * 2 + 6, 28); }
  rect(c, x, g - 44, 0.5, 22, '#d0d0d0');
  const wave = Math.sin(t * 4) * 1; rect(c, x + 0.5, g - 44, 11, 6 + wave, col); rect(c, x + 0.5, g - 44, 11, 0.5, '#ffffff66');
  const hpw = Math.max(0, (22 * b.hp) / Math.max(1, b.mhp));
  rect(c, x - 11.5, g - 49, 23, 3.5, '#000'); rect(c, x - 11, g - 48.5, hpw, 2.5, b.hp / b.mhp > 0.35 ? '#e8453c' : '#ff9a30');
  if (L > 0) wtext(c, `+${L}`, x, g - 50.5, '#9ad4ff', 'center', 4.5);
}

function elevDoorOpen(s: Snapshot['elev']): number {
  if (s.state === 'open') return Math.min(1, (ELEV_OPEN_TIME - s.timer) / 0.6);
  if (s.state === 'closing') return Math.max(0, s.timer / ELEV_CLOSE_TIME);
  return 0;
}

function drawShaft(c: CanvasRenderingContext2D, f: Frame, camX: number, floor: number): void {
  const e = f.snap.elev; const x = -camX;
  if (x < -SHAFT_W) return;
  const here = Math.abs(e.pos - floor) < 0.02;
  const open = here ? elevDoorOpen(e) : 0;
  const dw = 36; const dx = x + 10; const dy = GROUND_Y - 54;
  rect(c, dx - 2, dy - 2, dw + 4, 56, '#000');
  rect(c, dx, dy, dw, 54, open > 0 ? '#f4e6b0' : '#3a3f4f');
  if (open > 0) rect(c, dx + 3, dy + 10, dw - 6, 44, '#d8c890');
  const half = (dw / 2) * (1 - open);
  vgrad(c, dx, dy, half, 54, '#9aa2b6', '#7a8296', 4); vgrad(c, dx + dw - half, dy, half, 54, '#9aa2b6', '#7a8296', 4);
  rect(c, dx + half - 0.5, dy, 0.5, 54, '#5a6176'); rect(c, dx + dw - half, dy, 0.5, 54, '#5a6176');
  rect(c, dx + 6, dy - 14, 24, 11, '#000');
  wtext(c, String(Math.round(f.elevPos)), dx + 16, dy - 5, '#ff9a30', 'center', 7);
  wtext(c, e.dir === 1 ? '▲' : e.dir === -1 ? '▼' : '', dx + 25, dy - 5.5, '#ff9a30', 'center', 5);
  // call buttons: up and down
  const called = e.calls.includes(floor);
  rect(c, dx + dw + 3, GROUND_Y - 36, 7, 14, '#000');
  rect(c, dx + dw + 4, GROUND_Y - 35, 5, 5.5, called ? '#ffcf30' : '#7a7f8f'); rect(c, dx + dw + 4, GROUND_Y - 29, 5, 5.5, called ? '#ffcf30' : '#7a7f8f');
  wtext(c, '▲', dx + dw + 6.5, GROUND_Y - 31, '#202020', 'center', 3.5); wtext(c, '▼', dx + dw + 6.5, GROUND_Y - 25, '#202020', 'center', 3.5);
}

// ---------- scenes ----------
export function drawFrame(c: CanvasRenderingContext2D, f: Frame): void {
  const s = f.snap; const loc = s.view.loc;
  rect(c, 0, 0, VIEW_W, VIEW_H, '#000');
  c.save();
  c.translate(0, TOP_BAR);
  c.beginPath(); c.rect(0, 0, VIEW_W, WORLD_H); c.clip();
  const sh = f.fx.shake;
  if (sh > 0) c.translate(q2((Math.random() - 0.5) * sh), q2((Math.random() - 0.5) * sh));
  if (loc[0] === 'c') drawCorridor(c, f, f.camX, Number(loc.slice(1)));
  else if (loc[0] === 'r') drawRoom(c, f, loc);
  else drawCar(c, f);
  drawTarget(c, f);
  const me = f.players.find((p) => p.id === f.meId);
  drawLighting(c, s, me ? (loc[0] === 'e' ? (VIEW_W - CAR_W) / 2 : 0) + me.x - (loc[0] === 'e' ? 0 : f.camX) : VIEW_W / 2, f.time);
  drawWorldOverlay(c, f);
  drawHud2(c, s, f.time);
  c.restore();
  // thin separators of the picture strip
  rect(c, 0, TOP_BAR - 0.5, VIEW_W, 0.5, '#343a66'); rect(c, 0, TOP_BAR + WORLD_H, VIEW_W, 0.5, '#343a66');
  // inventory on top, status at the bottom
  drawBottomBar(c, f);
  c.save(); c.translate(0, TOP_BAR + WORLD_H); drawTopBar(c, f); c.restore();
}

function drawCorridor(c: CanvasRenderingContext2D, f: Frame, camX: number, floor: number): void {
  const roof = floor === f.floors;
  const bg = roof ? getRoofBg() : getCorridorBg();
  c.drawImage(bg, camX * TEX, 0, VIEW_W * TEX, WORLD_H * TEX, 0, 0, VIEW_W, WORLD_H);
  if (!roof) {
    for (let x = SHAFT_W + 4; x < CORRIDOR_W; x += 12) {
      const sx = x - camX; if (sx < -2 || sx > VIEW_W) continue;
      if (Math.floor(f.time * 2 + x / 12) % 3 !== 0) rect(c, q2(sx), 10 + Math.sin((x - SHAFT_W - 4) / 8) * 2 + 2, 2, 2, ['#ffd84a', '#ff6a5a', '#6ab4ff', '#7ae07a'][(x / 12) % 4 | 0]);
    }
    DOOR_XS.forEach((dx, i) => {
      const sx = dx - camX; if (sx < -30 || sx > VIEW_W + 30) return;
      wtext(c, `${floor}0${i + 1}`, q2(sx), GROUND_Y - 62.5, '#222', 'center', 5);
      const rm = f.snap.rooms[i];
      if (rm) {
        const th = THEME_INFO[(rm.th as Theme) in THEME_INFO ? (rm.th as Theme) : 'plain'];
        if (rm.th !== 'plain') { rect(c, q2(sx) - 4, GROUND_Y - 73, 8, 3, '#000'); rect(c, q2(sx) - 3.5, GROUND_Y - 72.5, 7, 2, th.plate); }
        if (rm.lk) { rect(c, q2(sx) + 5, GROUND_Y - 34, 6, 6, '#000'); rect(c, q2(sx) + 5.5, GROUND_Y - 33.5, 5, 5, '#e0b030'); rect(c, q2(sx) + 6.5, GROUND_Y - 37, 3, 3, '#aab0b8'); rect(c, q2(sx) + 7.5, GROUND_Y - 31.5, 1, 2, '#000'); }
      }
    });
  }
  drawShaft(c, f, camX, floor);
  for (const b of f.snap.bases) drawBase(c, b, camX, f, f.time);
  for (const it of f.items) { const sx = it.x - camX; if (sx > -14 && sx < VIEW_W + 14) drawItem(c, it.k, sx, it.z, f.time); }
  drawEntities(c, f, camX);
}

function drawFurniture(c: CanvasRenderingContext2D, t: string, x: number, dim: boolean): void {
  const g = GROUND_Y; const d = FURN_DEF[t]; if (!d) return;
  const wood = dim ? '#6a5a4a' : '#a0703c'; const woodD = dim ? '#54463a' : '#7a5230'; const gold = '#e0b84a';
  rect(c, x - d.w / 2 - 0.5, g - d.h - 0.5, d.w + 1, d.h + 0.5, '#000');
  switch (t) {
    case 'wardrobe':
      vgrad(c, x - d.w / 2, g - d.h, d.w, d.h, wood, woodD, 6); rect(c, x - 0.25, g - d.h, 0.5, d.h, '#00000066');
      rect(c, x - d.w / 2 + 2, g - d.h + 3, d.w / 2 - 3, d.h - 8, '#00000022'); rect(c, x + 1, g - d.h + 3, d.w / 2 - 3, d.h - 8, '#00000022');
      rect(c, x - 3, g - 24, 1.5, 4, gold); rect(c, x + 1.5, g - 24, 1.5, 4, gold); rect(c, x - d.w / 2, g - d.h, d.w, 1, '#ffffff33'); break;
    case 'fridge':
      vgrad(c, x - d.w / 2, g - d.h, d.w, d.h, dim ? '#bcc6ce' : '#f4f8fc', dim ? '#98a2aa' : '#d0dce6', 6); rect(c, x - d.w / 2, g - 30, d.w, 1, '#8a96a2');
      rect(c, x + 6, g - 42, 2, 9, '#5a6470'); rect(c, x + 6, g - 26, 2, 11, '#5a6470'); rect(c, x - 8, g - 44, 6, 3, '#e8453c'); break;
    case 'nightstand':
      vgrad(c, x - d.w / 2, g - d.h, d.w, d.h, wood, woodD, 4); rect(c, x - 9, g - 20, 18, 8, '#00000030'); rect(c, x - 9, g - 10, 18, 7, '#00000030');
      rect(c, x - 1.5, g - 16, 3, 1.5, gold); rect(c, x - 1.5, g - 6, 3, 1.5, gold); rect(c, x - 5, g - d.h - 5, 10, 5, '#f0d878'); rect(c, x - 0.5, g - d.h - 1, 1, 1, '#444'); break;
    case 'shelf':
      rect(c, x - d.w / 2, g - d.h, d.w, d.h, woodD);
      for (let i = 0; i < 3; i++) { const yy = g - d.h + 3 + i * 12; rect(c, x - d.w / 2 + 1, yy + 8, d.w - 2, 1.5, wood); for (let j = 0; j < 5; j++) rect(c, x - d.w / 2 + 2 + j * 5.5, yy + 1, 4, 7, ['#c8202a', '#2a5a9a', '#2a8a3a', '#c8a030', '#8a4aa0'][(i + j) % 5]); }
      break;
    case 'chest':
      vgrad(c, x - d.w / 2, g - d.h, d.w, d.h, '#8a5a30', '#5a3a1c', 4); rect(c, x - d.w / 2, g - d.h + 6, d.w, 1.5, '#d0a040'); rect(c, x - 2, g - d.h + 5, 4, 4, gold);
      rect(c, x - d.w / 2, g - d.h, d.w, 1, '#ffffff33'); break;
    case 'sofa':
      rect(c, x - d.w / 2, g - 24, d.w, 20, dim ? '#6a4a4a' : '#9a3a46'); rect(c, x - d.w / 2, g - 24, d.w, 6, dim ? '#7a5a5a' : '#b0505c'); rect(c, x - d.w / 2 - 1, g - 16, 5, 14, dim ? '#6a4a4a' : '#8a2a36'); rect(c, x + d.w / 2 - 4, g - 16, 5, 14, dim ? '#6a4a4a' : '#8a2a36');
      rect(c, x - 14, g - 15, 13, 8, dim ? '#7a5a5a' : '#b04a58'); rect(c, x + 1, g - 15, 13, 8, dim ? '#7a5a5a' : '#b04a58'); rect(c, x - d.w / 2 + 2, g - 4, 3, 4, '#3a2a1a'); rect(c, x + d.w / 2 - 5, g - 4, 3, 4, '#3a2a1a'); break;
    case 'cabinet':
      vgrad(c, x - d.w / 2, g - d.h, d.w, d.h, wood, woodD, 5); rect(c, x - 9, g - d.h + 3, 18, 12, '#9ac8e0'); rect(c, x - 9, g - d.h + 3, 18, 0.5, '#fff'); rect(c, x - 9, g - 16, 18, 12, '#00000030'); rect(c, x - 1.5, g - 10, 3, 1.5, gold); break;
    case 'medcabinet':
      vgrad(c, x - d.w / 2, g - d.h, d.w, d.h, '#f4f4f4', '#cfd6dc', 5); rect(c, x - 2.5, g - d.h + 8, 5, 1, '#d02828'); rect(c, x - 0.5, g - d.h + 6, 1, 5, '#d02828');
      rect(c, x - 9, g - 22, 18, 0.5, '#8a96a2'); rect(c, x - 9, g - 12, 18, 0.5, '#8a96a2'); for (let i = 0; i < 3; i++) rect(c, x - 8 + i * 6, g - 21, 4, 5, ['#e8453c', '#3a8de8', '#4cc24f'][i]); break;
    case 'coffeemachine':
      rect(c, x - 11, g - 28, 22, 28, '#2a2a30'); rect(c, x - 10, g - 27, 20, 3, '#6a6a74'); rect(c, x - 6, g - 14, 12, 8, '#101018'); rect(c, x - 3, g - 12, 6, 4, '#f0f0e8'); rect(c, x + 5, g - 22, 3, 3, '#e8453c'); rect(c, x - 9, g - 22, 5, 3, '#4cc24f'); break;
    case 'workbench':
      rect(c, x - 20, g - 14, 40, 3, '#9a6a3a'); rect(c, x - 18, g - 11, 3, 11, '#6a4a2a'); rect(c, x + 15, g - 11, 3, 11, '#6a4a2a'); rect(c, x - 14, g - 20, 6, 6, '#c83030'); rect(c, x - 2, g - 18, 10, 4, '#aab0b8'); rect(c, x + 10, g - 24, 2, 10, '#6a4a2a'); rect(c, x + 8, g - 25, 6, 3, '#aab0b8'); break;
    case 'toolbox':
      rect(c, x - 13, g - 14, 26, 14, '#000'); rect(c, x - 12.5, g - 13.5, 25, 13, '#c83030'); rect(c, x - 12.5, g - 13.5, 25, 1, '#ff7a6a'); rect(c, x - 4, g - 17, 8, 3, '#8a1a1a'); rect(c, x - 1.5, g - 9, 3, 2, '#e0b84a'); break;
    case 'gunsafe':
      vgrad(c, x - 13, g - 30, 26, 30, '#5a6070', '#3a4050', 5); rect(c, x - 9, g - 24, 18, 20, '#2a2e3a'); rect(c, x + 3, g - 15, 4, 4, '#e0b84a'); rect(c, x - 7, g - 20, 6, 2, '#0a0a10'); rect(c, x - 7, g - 16, 6, 2, '#0a0a10'); break;
    case 'fusebox':
      rect(c, x - 11, g - 30, 22, 30, '#000'); rect(c, x - 10.5, g - 29.5, 21, 29, '#6a6e78'); rect(c, x - 8, g - 26, 16, 20, '#2a2e3a');
      for (let i = 0; i < 4; i++) { rect(c, x - 6 + i * 4, g - 24, 2.5, 6, '#ffe030'); rect(c, x - 6 + i * 4, g - 14, 2.5, 6, i % 2 ? '#ff5030' : '#4cc24f'); } rect(c, x - 3, g - 33, 6, 3, '#ffe030'); break;
    case 'desk':
      rect(c, x - d.w / 2, g - 12, d.w, 3, wood); rect(c, x - d.w / 2 + 2, g - 9, 3, 9, woodD); rect(c, x + d.w / 2 - 5, g - 9, 3, 9, woodD); rect(c, x - 4, g - 22, 10, 8, '#202838'); rect(c, x - 3, g - 21, 8, 6, '#6a9ae0'); rect(c, x - 0.5, g - 14, 3, 2, '#444'); rect(c, x - d.w / 2 + 3, g - 17, 6, 5, '#e8d8a0'); break;
  }
}

function drawRoom(c: CanvasRenderingContext2D, f: Frame, loc: string): void {
  const r = Number(loc.split('-')[1]);
  const camX = f.camX;
  c.drawImage(getRoomBg(r, f.snap.theme as Theme), 0, 0, ROOM_W * TEX, WORLD_H * TEX, -camX, 0, ROOM_W, WORLD_H);
  c.save(); c.translate(-camX, 0);
  for (let x = 6; x < ROOM_W; x += 12) if (Math.floor(f.time * 2 + x / 12) % 3) rect(c, x, 10 + Math.sin(x / 8) * 2 + 2, 2, 2, ['#ffd84a', '#ff6a5a', '#6ab4ff', '#7ae07a'][(x / 12) % 4 | 0]);
  const [rf, rn] = loc.slice(1).split('-').map(Number);
  wtext(c, `${rf}0${rn + 1}`, ROOM_DOOR_X, GROUND_Y - 62, '#e8e8e8', 'center', 4.5);
  for (const fu of f.snap.furn) {
    drawFurniture(c, fu.t, fu.x, !fu.ready);
    if (fu.ready && Math.floor(f.time * 3) % 4 === 0) rect(c, fu.x + 8, GROUND_Y - 30, 1, 1, '#fff');
  }
  for (const b of f.snap.bases) drawBase(c, b, 0, f, f.time);
  for (const it of f.items) drawItem(c, it.k, it.x, it.z, f.time);
  c.restore();
  drawEntities(c, f, camX);
}

function drawCar(c: CanvasRenderingContext2D, f: Frame): void {
  const e = f.snap.elev; const ox = (VIEW_W - CAR_W) / 2;
  const moving = e.state === 'moving';
  rect(c, 0, 0, VIEW_W, WORLD_H, '#0c0d14');
  // shaft rails scroll smoothly with the car's real position
  const off = (f.elevPos * 60) % 20;
  for (let y = -20; y < WORLD_H + 20; y += 20) { rect(c, 0, y + off, ox - 4, 1, '#242636'); rect(c, ox + CAR_W + 4, y + off, VIEW_W - ox - CAR_W, 1, '#242636'); }
  rect(c, ox - 4, 0, 1, WORLD_H, '#1a1c28'); rect(c, ox + CAR_W + 3, 0, 1, WORLD_H, '#1a1c28');
  c.save(); c.translate(ox, 0);
  rect(c, 0, 0, CAR_W, GROUND_Y, '#6a5a3a');
  wallpaper(c, 3, 4, CAR_W - 6, GROUND_Y - 8, '#8a7348', 'rgba(255,255,255,0.1)');
  rect(c, 3, GROUND_Y - 38, CAR_W - 6, 1.5, '#b0b8c4'); rect(c, 3, GROUND_Y - 39, CAR_W - 6, 0.5, '#e0e6ee');
  rect(c, 0, GROUND_Y, CAR_W, WORLD_H - GROUND_Y, '#3a3f4f'); rect(c, 0, GROUND_Y, CAR_W, 1, '#4a5064');
  garland(c, 4, CAR_W - 4, 6);
  rect(c, CAR_W / 2 - 14, 2, 28, 3, '#fff4c0');
  // floor display
  rect(c, CAR_W / 2 - 16, 12, 32, 14, '#000');
  wtext(c, String(Math.round(f.elevPos)), CAR_W / 2 - 5, 23.5, '#ff9a30', 'center', 8);
  wtext(c, e.dir === 1 ? '▲' : e.dir === -1 ? '▼' : '•', CAR_W / 2 + 9, 22.5, '#ff9a30', 'center', 6);
  // button panel for up to 9 floors
  rect(c, CAR_W - 40, 28, 34, 56, '#20232e'); rect(c, CAR_W - 40, 28, 34, 0.5, '#4a5064');
  for (let i = 0; i < 9; i++) {
    const bx = CAR_W - 36 + (i % 3) * 10; const by = 68 - Math.floor(i / 3) * 14; const fl = i + 1;
    const exists = fl <= f.floors;
    const lit = e.targets.includes(fl); const cur = Math.round(e.pos) === fl;
    rect(c, bx, by, 9, 11, '#000');
    rect(c, bx + 0.5, by + 0.5, 8, 10, !exists ? '#33363f' : lit ? '#ffcf30' : cur ? '#7ae07a' : '#8a90a0');
    if (exists) wtext(c, fl === f.floors ? 'R' : String(fl), bx + 4.5, by + 8.5, '#101010', 'center', 5);
  }
  // doors
  const open = elevDoorOpen(e); const dw = 44; const dx = 18;
  rect(c, dx - 2, GROUND_Y - 62, dw + 4, 62, '#000');
  rect(c, dx, GROUND_Y - 60, dw, 60, open > 0 ? '#f0e4b0' : '#3a3f4f');
  const half = (dw / 2) * (1 - open);
  vgrad(c, dx, GROUND_Y - 60, half, 60, '#aab2c6', '#7a8296', 5); vgrad(c, dx + dw - half, GROUND_Y - 60, half, 60, '#aab2c6', '#7a8296', 5);
  rect(c, dx + half - 0.5, GROUND_Y - 60, 0.5, 60, '#5a6176');
  if (e.state === 'open') { rect(c, dx + 8, GROUND_Y - 76, 28, 5, '#000'); rect(c, dx + 9, GROUND_Y - 75, Math.max(0, (26 * e.timer) / ELEV_OPEN_TIME), 3, '#7ae07a'); }
  c.restore();
  void moving;
  c.save(); c.translate(ox, 0);
  drawEntities(c, f, 0);
  c.restore();
}

function drawEntities(c: CanvasRenderingContext2D, f: Frame, camX: number): void {
  for (const tr of f.snap.traps) drawTrap(c, tr.k, tr.x - camX, tr.own, f.time);
  for (const n of f.snap.nades) drawNade(c, n.k, n.x - camX, f.time);
  for (const p of f.pets) drawPet(c, p, camX, f.time);
  for (const p of f.players) drawPlayer(c, p, camX, f.time);
  for (const b of f.bullets) {
    const x = q2(b.x - camX); const y = GROUND_Y - b.z;
    if (b.k === 'snowball') { rect(c, x - 1.5, y - 1.5, 3, 3, '#fff'); rect(c, x - 0.5, y - 0.5, 1, 1, '#cfe8ff'); }
    else { rect(c, x - (b.d === 1 ? 4 : 0), y - 0.5, 5, 1, '#fff6b0'); rect(c, x - (b.d === 1 ? 8 : -3), y - 0.5, 5, 1, '#ffd030'); }
  }
  f.fx.draw(c, camX);
}

/** White outline around whatever E / F will act on, like the target frame in The Escapists. */
function drawTarget(c: CanvasRenderingContext2D, f: Frame): void {
  const t = f.snap.you.tgt; const loc = f.snap.view.loc;
  if (!t || !f.snap.you.alive || loc[0] === 'e') return;
  const x = q2(t.x - f.camX);
  const bottom = GROUND_Y - (t.z ?? 0) + (t.k === 'item' ? -1 : 1);
  const pulse = 0.65 + Math.sin(f.time * 8) * 0.25;
  c.save();
  c.globalAlpha = pulse; c.strokeStyle = '#ffffff'; c.lineWidth = 1;
  c.strokeRect(x - t.w / 2, bottom - t.h, t.w, t.h);
  c.globalAlpha = 1; c.fillStyle = '#ffffff';
  const L = 3;
  for (const [cx, cy, sx, sy] of [[x - t.w / 2, bottom - t.h, 1, 1], [x + t.w / 2, bottom - t.h, -1, 1], [x - t.w / 2, bottom, 1, -1], [x + t.w / 2, bottom, -1, -1]] as const) {
    c.fillRect(Math.min(cx, cx + sx * L), cy - 0.5, L, 1); c.fillRect(cx - 0.5, Math.min(cy, cy + sy * L), 1, L);
  }
  c.restore();
}

function drawWorldOverlay(c: CanvasRenderingContext2D, f: Frame): void {
  const s = f.snap; const y = s.you;
  if (f.hint) wtext(c, f.hint, VIEW_W / 2, WORLD_H - 5, '#fff6b0', 'center', 6.5);
  if (y.canPlace && y.tgt?.k !== 'base') wtext(c, '[B] Поставити базу тут', VIEW_W / 2, WORLD_H - 13, '#9affc0', 'center', 5);
  if (y.alarm > 0 && Math.floor(f.time * 4) % 2) {
    c.save(); c.strokeStyle = 'rgba(255,40,40,0.75)'; c.lineWidth = 3; c.strokeRect(1.5, 1.5, VIEW_W - 3, WORLD_H - 3); c.restore();
  }
  if (y.search > 0) {
    const k = 1 - y.search / y.searchMax;
    rect(c, VIEW_W / 2 - 22, 36, 44, 6, '#000'); rect(c, VIEW_W / 2 - 21, 37, 42 * k, 4, '#ffe08a');
    wtext(c, 'Обшук...', VIEW_W / 2, 34, '#fff', 'center', 5);
  }
  if (!y.alive) {
    c.fillStyle = 'rgba(40,0,0,0.35)'; c.fillRect(0, 0, VIEW_W, WORLD_H);
    if (y.eliminated) wtext(c, 'ТЕБЕ ВИБИТО. Дивишся як глядач', VIEW_W / 2, 52, '#ff9a8a', 'center', 8);
    else wtext(c, `Ти загинув. Респавн через ${Math.ceil(y.respawn)}c`, VIEW_W / 2, 52, '#ffd0c0', 'center', 8);
    if (s.view.spec !== null) wtext(c, `Спостерігаєш: ${f.roster.get(s.view.spec)?.name ?? '?'}`, VIEW_W / 2, 64, '#fff', 'center', 6);
  }
  if (f.banner) { c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(0, 40, VIEW_W, 24); wtext(c, f.banner, VIEW_W / 2, 56, '#ffe08a', 'center', 10); }
}

// ---------- UI bars (black strips above and below the picture) ----------
function hearts(c: CanvasRenderingContext2D, x: number, y: number, hp: number): void {
  for (let i = 0; i < 8; i++) {
    const full = hp >= (i + 1) * 12.5 - 0.01; const half = !full && hp > i * 12.5;
    rect(c, x + i * 9, y, 8, 7, '#000');
    rect(c, x + i * 9 + 0.5, y + 0.5, 7, 6, full ? '#e8453c' : '#3a2530');
    if (half) rect(c, x + i * 9 + 0.5, y + 0.5, 3.5, 6, '#e8453c');
    if (full) rect(c, x + i * 9 + 2, y + 1.5, 1.5, 1.5, '#ff8a85');
  }
}

function shields(c: CanvasRenderingContext2D, x: number, y: number, hp: number, max: number): void {
  for (let i = 0; i < Math.round(max / 12.5); i++) {
    const full = hp >= (i + 1) * 12.5 - 0.01; const part = !full && hp > i * 12.5;
    rect(c, x + i * 9, y, 8, 8, '#000');
    rect(c, x + i * 9 + 0.5, y + 0.5, 7, 7, '#1e2a3c');
    if (full || part) rect(c, x + i * 9 + 0.5, y + 0.5, full ? 7 : 3.5, 7, '#5aa8ff');
    if (full) rect(c, x + i * 9 + 1.5, y + 1.5, 1.5, 3, '#cfe8ff');
  }
}

function drawTopBar(c: CanvasRenderingContext2D, f: Frame): void {
  const s = f.snap; const y = s.you;
  rect(c, 0, 0, VIEW_W, TOP_BAR - 0.5, '#0a0b12');
  hearts(c, 4, 3, y.hp);
  wtext(c, String(Math.ceil(y.hp)), 78, 9.5, '#ff9a95', 'left', 5);
  if (y.armorMax > 0) shields(c, 96, 2.5, y.armor, y.armorMax);
  // stamina
  const flash = y.exh && Math.floor(f.time * 5) % 2;
  rect(c, 4, 13, 74, 6, '#000'); rect(c, 4.5, 13.5, 73, 5, '#1c2a1c');
  rect(c, 4.5, 13.5, (73 * y.stam) / STAM_MAX, 5, flash ? '#ff5a4a' : y.exh ? '#c8503a' : y.stam > 30 ? '#6ad850' : '#e8c030');
  rect(c, 4.5, 13.5, (73 * y.stam) / STAM_MAX, 1, '#ffffff44');
  wtext(c, 'СТАМІНА', 80, 18.5, y.exh ? '#ff9a8a' : '#9ac89a', 'left', 4.5);
  // base
  const baseTxt = y.base.has ? `БАЗА ${Math.ceil(y.base.hp)}/${y.base.mhp}  рів.${y.base.lvl}/${MAX_FORT}` : y.eliminated ? 'ВИБУВ' : 'БАЗИ НЕМА';
  wtext(c, baseTxt, 4, 27, y.base.has ? '#9ad4ff' : '#ff9a8a', 'left', 5);
  // centre: floor and match state
  const fl = Number(s.view.loc[0] === 'c' ? s.view.loc.slice(1) : s.view.loc[0] === 'r' ? s.view.loc.slice(1).split('-')[0] : Math.round(s.elev.pos));
  const place = s.view.loc[0] === 'e' ? 'ЛІФТ' : fl === f.floors ? 'ДАХ' : `ПОВЕРХ ${fl}`;
  wtext(c, place, 162, 9, '#ffe08a', 'center', 7);
  wtext(c, `Твій поверх: ${y.floor}`, 162, 17, '#8a90a8', 'center', 4.5);
  if (y.alarm > 0 && Math.floor(f.time * 4) % 2) wtext(c, `!!! ЛАМАЮТЬ БАЗУ (пов. ${y.base.floor}) !!!`, 162, 26, '#ff5050', 'center', 5.5);
  else if (s.prep > 0) wtext(c, `ПІДГОТОВКА ${s.prep}c: бої вимкнені`, 162, 26, '#9affc0', 'center', 5);
  else wtext(c, `${Math.floor(s.clock / 60)}:${String(s.clock % 60).padStart(2, '0')}`, 162, 26, '#8a90a8', 'center', 5);
  // roster 2 x 4
  let i = 0;
  for (const [id, st] of s.status) {
    const r = f.roster.get(id); if (!r) continue;
    const col = i % 2; const row = Math.floor(i / 2); const rx = 222 + col * 50; const ry = 2 + row * 7;
    rect(c, rx, ry + 0.5, 4, 4, PLAYER_COLORS[r.color % 8]);
    if (r.team >= 0) rect(c, rx - 0.5, ry + 5, 5, 1, TEAM_COLORS[r.team % 2]);
    const label = st === 0 ? '✕' : st === 1 ? '■' : st === 2 ? '□' : '…';
    wtext(c, `${r.name.slice(0, 6)} ${label}`, rx + 6, ry + 5, st === 0 ? '#707080' : '#fff', 'left', 4);
    i++;
  }
}

function slotBox(c: CanvasRenderingContext2D, x: number, y: number, active: boolean, have: boolean): void {
  rect(c, x, y, 22, 22, active ? '#ffe08a' : '#343a66');
  rect(c, x + 0.5, y + 0.5, 21, 21, have ? '#1c2040' : '#12142a');
  if (active) { rect(c, x + 0.5, y + 0.5, 21, 21, '#2a2a10'); rect(c, x + 1, y + 1, 20, 20, '#1c2040'); }
}

function drawBottomBar(c: CanvasRenderingContext2D, f: Frame): void {
  const y = f.snap.you; const top = 0;
  rect(c, 0, top, VIEW_W, BOT_BAR - 0.5, '#0a0b12');
  const by = top + 4;
  let x = 4;
  const slot = (key: string, have: boolean, active: boolean, count: string, draw: (cx: number, cy: number) => void): void => {
    slotBox(c, x, by, active, have);
    c.save(); if (!have) c.globalAlpha = 0.28;
    draw(x + 11, by + 15);
    c.restore();
    wtext(c, key, x + 2, by + 6, active ? '#ffe08a' : '#8a90b8', 'left', 4.5);
    if (count) wtext(c, count, x + 21, by + 20.5, '#e8eaf6', 'right', 4.2);
    x += 24;
  };
  // weapon slots Z X C V
  const wslots: ['z' | 'x' | 'c' | 'v', WeaponId | null][] = [['z', 'fist'], ['x', y.weapons.includes('sledge') ? 'sledge' : null], ['c', y.weapons.includes('pistol') ? 'pistol' : null], ['v', y.weapons.includes('snowball') ? 'snowball' : y.weapons.includes('cane') ? 'cane' : null]];
  for (const [k, w] of wslots) {
    const have = w !== null; const wid: WeaponId = w ?? (k === 'x' ? 'sledge' : k === 'c' ? 'pistol' : 'snowball');
    slot(k.toUpperCase(), have, have && y.cur === w, k === 'c' && have ? `${y.ammo}` : '', (cx, cy) => {
      if (wid === 'fist') { rect(c, cx - 4, cy - 10, 8, 7, '#000'); rect(c, cx - 3.5, cy - 9.5, 7, 6, '#f0c8a0'); rect(c, cx - 3.5, cy - 9.5, 7, 1, '#fff4e0'); for (let i = 1; i < 4; i++) rect(c, cx - 3.5 + i * 1.75, cy - 9, 0.5, 4, '#c89868'); }
      else if (wid === 'sledge') sprite(c, 'item_sledgehammer', cx, cy - 1, false, 0, 0.9);
      else if (wid === 'pistol') sprite(c, 'item_pistol', cx, cy - 3, false, 0, 1);
      else if (wid === 'snowball') sprite(c, 'item_snowball', cx, cy - 3, false, 0, 1.4);
      else sprite(c, 'item_candy_cane', cx, cy, false, 0, 0.8);
    });
  }
  x += 4;
  const cons = (key: string, name: 'item_bandage' | 'item_medkit' | 'item_mandarin', n: number, max: number): void =>
    slot(key, n > 0, false, `${n}/${max}`, (cx, cy) => { sprite(c, name, cx, cy - 2, false, 0, 1.2); });
  cons('H', 'item_bandage', y.bandage, ITEM_MAX.bandage);
  cons('H', 'item_medkit', y.medkit, ITEM_MAX.medkit);
  cons('H', 'item_mandarin', y.mandarin, ITEM_MAX.mandarin);
  x += 4;
  slot('B', y.scrap > 0, false, `${y.scrap}/${ITEM_MAX.scrap}`, (cx, cy) => { sprite(c, 'item_scrap', cx, cy - 2, false, 0, 1); });
  slot('', y.ammo > 0, false, `${y.ammo}/${AMMO_MAX}`, (cx, cy) => { sprite(c, 'item_ammo', cx, cy - 2, false, 0, 1.2); });
  x += 4;
  slot('', !!y.o, false, '', (cx, cy) => { setPieceIcon(c, y.o ?? 'santa', 'outfit', cx, cy - 1); });
  slot('', !!y.h, false, '', (cx, cy) => { setPieceIcon(c, y.h ?? 'santa', 'hat', cx, cy - 1); });
  // set and ability
  const tx = x + 2;
  if (y.set) {
    const cd = y.ability > 0 ? `${Math.ceil(y.ability)}c` : y.ability === 0 ? '[Q] готово' : '';
    wtext(c, SETS[y.set].name, tx, by + 8, SETS[y.set].color, 'left', 4.5);
    wtext(c, `${SETS[y.set].ability} ${cd}`, tx, by + 16, '#c8c8d8', 'left', 4);
  } else if (y.o || y.h) wtext(c, 'Збери 2 речі одного сету', tx, by + 10, '#c8c8d8', 'left', 4);
  else wtext(c, 'Сет: 2 речі', tx, by + 10, '#707590', 'left', 4);
  void CORE_HP; void WEAPONS; void DOOR_XS; void CORRIDOR_W; void ROOM_DOOR_HW; void MAX_HP;
}
