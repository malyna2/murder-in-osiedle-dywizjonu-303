// Game rules and constants shared by server and client. Numbers are starting values for balance.

export const TICK_HZ = 30;
export const DT = 1 / TICK_HZ;

export const MAX_FLOORS = 9; // 8 players + the neutral roof
export const MAX_PLAYERS = 8;
export type Mode = 'ffa' | '2v2';
export const TEAM_COLORS = ['#e8453c', '#3c8de8'];
export const TEAM_NAMES = ['Червоні', 'Сині'];
/** Floors that exist for n players: one floor per player plus the neutral roof on top. */
export const floorsFor = (n: number): number => Math.min(MAX_FLOORS, Math.max(2, n) + 1);
export const CORRIDOR_W = 700;
export const ROOM_W = 480;
export const CAR_W = 160;
// Picture: a narrow strip of world in the middle, black UI bars above and below (logical units).
export const VIEW_W = 320;
export const WORLD_H = 120;
export const TOP_BAR = 30;
export const BOT_BAR = 30;
export const VIEW_H = TOP_BAR + WORLD_H + BOT_BAR;
export const GROUND_Y = 100; // y of the floor line (feet) inside the world strip
export const SHAFT_W = 56; // elevator door zone at the left edge of every corridor
export const DOOR_XS = [170, 262, 354, 446, 538]; // room door centres in the corridor (close together)
export const DOOR_HW = 14;
export const ROOMS_PER_FLOOR = DOOR_XS.length;
export const ROOM_DOOR_X = 240; // the door in the middle of a room
export const ROOM_DOOR_HW = 16;
/** Furniture of a room: left and right of the central door. `w`,`h` are used for the interaction outline. */
export const FURN_DEF: Record<string, { w: number; h: number }> = {
  medcabinet: { w: 24, h: 34 }, coffeemachine: { w: 22, h: 30 }, workbench: { w: 40, h: 26 }, toolbox: { w: 26, h: 16 }, gunsafe: { w: 26, h: 30 }, fusebox: { w: 22, h: 30 },
  wardrobe: { w: 26, h: 46 }, fridge: { w: 22, h: 48 }, nightstand: { w: 22, h: 22 }, shelf: { w: 30, h: 40 },
  chest: { w: 28, h: 18 }, sofa: { w: 40, h: 24 }, cabinet: { w: 24, h: 34 }, desk: { w: 34, h: 26 },
};
export const FURN_SLOTS: { x: number; t: string }[] = [
  { x: 40, t: 'wardrobe' }, { x: 88, t: 'nightstand' }, { x: 134, t: 'sofa' }, { x: 188, t: 'fridge' },
  { x: 296, t: 'shelf' }, { x: 340, t: 'chest' }, { x: 388, t: 'desk' }, { x: 440, t: 'cabinet' },
];
export const FURN_REACH = 20;
export const ITEM_REACH = 14;

export const PLAYER_HW = 5;
export const PLAYER_H = 22;
export const SPEED = 70;
export const SPRINT_MULT = 1.7;
export const STAM_MAX = 100;
export const STAM_DRAIN = 30; // per second of sprint
export const STAM_REGEN = 16; // per second
export const STAM_REGEN_DELAY = 0.8;
export const STAM_RESUME = 25; // after running dry, sprint comes back at this level
export const MANDARIN_STAM = 50;
export const JUMP_V = 230; // apex about 29 units
export const JUMP_STAM = 18; // one jump costs this much stamina
export const GRAVITY = 900; // only for tossed items
export const MAX_HP = 100;
export const KB_DECAY = 9;

// Elevator
export const ELEV_SPEED = 0.55; // floors per second
export const ELEV_OPEN_TIME = 3; // doors stay open (fixed)
export const ELEV_CLOSE_TIME = 0.6;

// Match
export const PREP_TIME = 45; // fights off, place your base
export const RESPAWN_TIME = 5;
export const MIDNIGHT_AT = 15 * 60; // after this the bases decay
export const START_COUNTDOWN = 5;
export const AIRDROP_EVERY = 75; // seconds between airdrops on the roof

// Base: one core whose HP grows linearly with every scrap invested; no extra objects are placed
export const CORE_HP = 150;
export const CORE_HW = 10;
export const FORTIFY_HP = 40;
export const MAX_FORT = 8;
export const SCRAP_MAX = 30;
export const AMMO_MAX = 48;
export const CONSUMABLE_MAX = 5;
export const MEDKIT_MAX = 3;
export const ITEM_MAX: Record<string, number> = { scrap: SCRAP_MAX, ammo: AMMO_MAX, bandage: CONSUMABLE_MAX, medkit: MEDKIT_MAX, mandarin: CONSUMABLE_MAX };

export type SetId = 'santa' | 'snowman' | 'ginger' | 'reindeer';
export const SET_IDS: SetId[] = ['santa', 'snowman', 'ginger', 'reindeer'];
export const SETS: Record<SetId, { name: string; color: string; ability: string }> = {
  santa: { name: 'Санта-Клаус', color: '#d02828', ability: 'Подарунок' },
  snowman: { name: 'Сніговик', color: '#e8f0ff', ability: 'Сніжки без ліку' },
  ginger: { name: 'Пряник', color: '#b8743a', ability: 'Цукерка-палиця' },
  reindeer: { name: 'Олень', color: '#3a9a50', ability: 'Міні-олень' },
};
export const SANTA_GIFT_CD = 30;
export const PET_HP = 33;
export const PET_DMG = 6;
export const PET_RESPAWN = 30;
/** Shield HP per worn set piece (2 pieces = +50 HP). Regenerates only at own base. */
export const ARMOR_PER_PIECE_HP = 25;

/** Weapon keys Z X C V: empty hand, sledgehammer, pistol, the weapon of the active set. */
export const SLOT_KEYS = ['z', 'x', 'c', 'v'] as const;
export type WeaponId = 'fist' | 'sledge' | 'cane' | 'pistol' | 'snowball' | 'shotgun' | 'crowbar' | 'pan' | 'poker' | 'extinguisher';
export interface WeaponDef {
  name: string;
  melee: boolean;
  dmg: number;
  cd: number;
  reach: number; // melee reach beyond the body
  kb: number;
  core: number; // damage to a base core
  speed?: number;
  range?: number;
  ammo?: boolean;
  ammoCost?: number;
}
export const WEAPONS: Record<WeaponId, WeaponDef> = {
  fist: { name: 'Кулак', melee: true, dmg: 7, cd: 0.35, reach: 16, kb: 90, core: 2 },
  sledge: { name: 'Кувалда', melee: true, dmg: 22, cd: 0.9, reach: 20, kb: 210, core: 25 },
  cane: { name: 'Цукерка-палиця', melee: true, dmg: 12, cd: 0.45, reach: 19, kb: 120, core: 20 },
  pistol: { name: 'Пістолет', melee: false, dmg: 18, cd: 0.4, reach: 0, kb: 70, core: 1, speed: 420, range: 360, ammo: true },
  snowball: { name: 'Сніжки', melee: false, dmg: 5, cd: 0.22, reach: 0, kb: 40, core: 0, speed: 230, range: 220 },
  shotgun: { name: 'Обріз', melee: false, dmg: 30, cd: 1.0, reach: 0, kb: 200, core: 8, speed: 380, range: 130, ammo: true, ammoCost: 2 },
  crowbar: { name: 'Ломик', melee: true, dmg: 14, cd: 0.55, reach: 18, kb: 130, core: 16 },
  pan: { name: 'Сковорідка', melee: true, dmg: 10, cd: 0.5, reach: 17, kb: 100, core: 6 },
  poker: { name: 'Кочерга', melee: true, dmg: 9, cd: 0.25, reach: 18, kb: 60, core: 3 },
  extinguisher: { name: 'Вогнегасник', melee: true, dmg: 2, cd: 1.3, reach: 40, kb: 330, core: 0 },
};

export type ItemKind =
  | 'scrap' | 'ammo' | 'bandage' | 'medkit' | 'mandarin' | 'pistol' | 'sledge' | 'gift' | 'airdrop' | 'stash' | 'shotgun' | 'crowbar' | 'pan' | 'poker' | 'extinguisher'
  | `${SetId}_outfit` | `${SetId}_hat`;

export const ITEM_NAMES: Record<string, string> = {
  scrap: 'Металобрухт', ammo: 'Набої', bandage: 'Бинт', medkit: 'Аптечка', mandarin: 'Мандарин',
  pistol: 'Пістолет', sledge: 'Кувалда', gift: 'Подарунок', airdrop: 'Airdrop',
};

export function parseSetPiece(kind: string): { set: SetId; slot: 'outfit' | 'hat' } | null {
  const m = /^(santa|snowman|ginger|reindeer)_(outfit|hat)$/.exec(kind);
  return m ? { set: m[1] as SetId, slot: m[2] as 'outfit' | 'hat' } : null;
}

export const PLAYER_COLORS = ['#e8453c', '#3c8de8', '#4cc24f', '#f0c030', '#b45be8', '#f08a30', '#3cd8d0', '#f070b0'];
export const PLAYER_COLOR_NAMES = ['Червоний', 'Синій', 'Зелений', 'Жовтий', 'Фіолетовий', 'Помаранчевий', 'Бірюзовий', 'Рожевий'];

export const CHAT_MAX = 120;
export const NAME_MAX = 16;
