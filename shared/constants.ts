// Game rules and constants shared by server and client. Numbers are starting values for balance.

export const TICK_HZ = 30;
export const DT = 1 / TICK_HZ;

export const FLOORS = 9;
export const MAX_PLAYERS = 8;
export const CORRIDOR_W = 1280;
export const ROOM_W = 320;
export const CAR_W = 160;
export const VIEW_W = 320;
export const VIEW_H = 180;
export const GROUND_Y = 156; // screen y of the floor line (feet)
export const SHAFT_W = 56; // elevator door zone at the left edge of every corridor
export const DOOR_XS = [170, 430, 690, 950, 1210]; // room door centres in the corridor
export const DOOR_HW = 14;
export const ROOMS_PER_FLOOR = DOOR_XS.length;
export const ROOM_EXIT_X = 30;
export const FURNITURE_XS = [120, 190, 260];
export const FURNITURE_TYPES = ['wardrobe', 'fridge', 'nightstand'] as const;

export const PLAYER_HW = 5;
export const PLAYER_H = 22;
export const SPEED = 78;
export const GRAVITY = 900;
export const JUMP_V = 240; // apex ~32px, plates are 36px so they cannot be hopped
export const MAX_HP = 100;
export const KB_DECAY = 9;

// Elevator
export const ELEV_SPEED = 1.6; // floors per second
export const ELEV_OPEN_TIME = 3; // doors stay open (fixed)
export const ELEV_CLOSE_TIME = 0.5;

// Match
export const PREP_TIME = 45; // fights off, place your base
export const RESPAWN_TIME = 5;
export const MIDNIGHT_AT = 15 * 60; // after this plates decay
export const START_COUNTDOWN = 5;

// Base
export const CORE_HP = 150;
export const PLATE_HP = 60;
export const PLATE_W = 8;
export const PLATE_H = 36;
export const CORE_HW = 10;
export const MAX_PLATES_PER_SIDE = 3;
export const SCRAP_MAX = 30;
export const AMMO_MAX = 48;
export const CONSUMABLE_MAX = 5;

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
export const ARMOR_PER_PIECE = 0.1;

export type WeaponId = 'fist' | 'sledge' | 'cane' | 'pistol' | 'snowball';
export interface WeaponDef {
  name: string;
  melee: boolean;
  dmg: number;
  cd: number;
  reach: number; // melee reach beyond the body
  kb: number;
  plate: number; // damage to fortification plates
  core: number; // damage to a base core
  speed?: number;
  range?: number;
  ammo?: boolean;
}
export const WEAPONS: Record<WeaponId, WeaponDef> = {
  fist: { name: 'Кулак', melee: true, dmg: 7, cd: 0.35, reach: 12, kb: 90, plate: 1, core: 2 },
  sledge: { name: 'Кувалда', melee: true, dmg: 22, cd: 0.9, reach: 18, kb: 210, plate: 30, core: 25 },
  cane: { name: 'Цукерка-палиця', melee: true, dmg: 12, cd: 0.45, reach: 17, kb: 120, plate: 22, core: 20 },
  pistol: { name: 'Пістолет', melee: false, dmg: 18, cd: 0.4, reach: 0, kb: 70, plate: 2, core: 1, speed: 420, range: 360, ammo: true },
  snowball: { name: 'Сніжки', melee: false, dmg: 5, cd: 0.22, reach: 0, kb: 40, plate: 0, core: 0, speed: 230, range: 220 },
};

export type ItemKind =
  | 'scrap' | 'ammo' | 'bandage' | 'medkit' | 'mandarin' | 'pistol' | 'sledge' | 'gift'
  | `${SetId}_outfit` | `${SetId}_hat`;

export const ITEM_NAMES: Record<string, string> = {
  scrap: 'Металобрухт', ammo: 'Набої', bandage: 'Бинт', medkit: 'Аптечка', mandarin: 'Мандарин',
  pistol: 'Пістолет', sledge: 'Кувалда', gift: 'Подарунок',
};

export function parseSetPiece(kind: string): { set: SetId; slot: 'outfit' | 'hat' } | null {
  const m = /^(santa|snowman|ginger|reindeer)_(outfit|hat)$/.exec(kind);
  return m ? { set: m[1] as SetId, slot: m[2] as 'outfit' | 'hat' } : null;
}

export const PLAYER_COLORS = ['#e8453c', '#3c8de8', '#4cc24f', '#f0c030', '#b45be8', '#f08a30', '#3cd8d0', '#f070b0'];
export const PLAYER_COLOR_NAMES = ['Червоний', 'Синій', 'Зелений', 'Жовтий', 'Фіолетовий', 'Помаранчевий', 'Бірюзовий', 'Рожевий'];

export const CHAT_MAX = 120;
export const NAME_MAX = 16;
