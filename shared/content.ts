// Content tables: rarity, new items, themed apartments, statuses, events, traps. Pure data shared by server and client.

export type Rarity = 0 | 1 | 2 | 3;
export const RARITY_NAMES = ['Звичайний', 'Рідкісний', 'Епічний', 'Дідова заначка'];
export const RARITY_COLORS = ['#cfd4e0', '#5ab4ff', '#c860ff', '#ffb030'];

/** Items kept in the player's `inv` (everything that is not a core field of the player). */
export type InvKind =
  | 'painkiller' | 'valerian' | 'greenka' | 'ascorbic' | 'coffee' | 'olivier' | 'holodets'
  | 'flashbang' | 'petard' | 'champagne' | 'trap_puddle' | 'trap_mouse' | 'trap_wire' | 'key';
export const INV_KINDS: InvKind[] = [
  'painkiller', 'valerian', 'greenka', 'ascorbic', 'coffee', 'olivier', 'holodets',
  'flashbang', 'petard', 'champagne', 'trap_puddle', 'trap_mouse', 'trap_wire', 'key',
];
export const USE_ORDER: InvKind[] = ['valerian', 'greenka', 'painkiller', 'olivier', 'holodets', 'ascorbic', 'coffee'];
export const THROW_ORDER: InvKind[] = ['flashbang', 'petard', 'champagne'];
export const TRAP_ORDER: InvKind[] = ['trap_puddle', 'trap_mouse', 'trap_wire'];
export const INV_MAX = 3;
export const KEY_MAX = 3;

export interface ItemInfo { name: string; rarity: Rarity; hint?: string }
export const ITEM_INFO: Record<string, ItemInfo> = {
  scrap: { name: 'Металобрухт', rarity: 0 }, ammo: { name: 'Набої', rarity: 0 }, bandage: { name: 'Бинт', rarity: 0 },
  mandarin: { name: 'Мандарин', rarity: 0 }, medkit: { name: 'Аптечка', rarity: 1 }, pistol: { name: 'Пістолет', rarity: 1 },
  sledge: { name: 'Кувалда', rarity: 1 }, gift: { name: 'Подарунок', rarity: 1 }, airdrop: { name: 'Airdrop', rarity: 2 },
  stash: { name: 'Дідова заначка', rarity: 3 },
  painkiller: { name: 'Знеболювальне', rarity: 0, hint: '[U] −30% урону, без відкидання 10 с' },
  valerian: { name: 'Валеріанка', rarity: 0, hint: '[U] знімає оглушення і засліплення' },
  greenka: { name: 'Зеленка', rarity: 0, hint: '[U] зупиняє кровотечу' },
  ascorbic: { name: 'Аскорбінка', rarity: 0, hint: '[U] +25% швидкості на 15 с' },
  coffee: { name: 'Кава', rarity: 1, hint: '[U] швидші удари 20 с, потім спад' },
  olivier: { name: 'Олів\'є', rarity: 1, hint: '[U] +40 ХП, їсти 4 с' },
  holodets: { name: 'Холодець', rarity: 1, hint: '[U] желейний щит: відбиває одну кулю' },
  flashbang: { name: 'Хлопавка', rarity: 1, hint: '[G] кинути: засліплює' },
  petard: { name: 'Петарда', rarity: 0, hint: '[G] кинути: вибух, ламає базу' },
  champagne: { name: 'Шампанське', rarity: 1, hint: '[G] кинути: піна засліплює і відкидає' },
  trap_puddle: { name: 'Калюжа', rarity: 0, hint: '[T] поставити: слизько' },
  trap_mouse: { name: 'Мишоловка', rarity: 0, hint: '[T] поставити: біль і оглушення' },
  trap_wire: { name: 'Розтяжка з гірлянди', rarity: 1, hint: '[T] поставити: підсікає і тривожить' },
  key: { name: 'Ключ від квартири', rarity: 1, hint: 'відкриває замкнену квартиру' },
  crowbar: { name: 'Ломик', rarity: 1, hint: 'відкриває двері, середньо ламає бази' },
  pan: { name: 'Сковорідка', rarity: 0, hint: 'відбиває кулі в момент удару' },
  poker: { name: 'Кочерга', rarity: 0, hint: 'швидка, може викликати кровотечу' },
  extinguisher: { name: 'Вогнегасник', rarity: 1, hint: 'відштовхує всіх у конусі' },
  shotgun: { name: 'Обріз', rarity: 2, hint: 'короткий радіус, сильний урон' },
};
export const itemInfo = (k: string): ItemInfo => ITEM_INFO[k] ?? (/_(outfit|hat)$/.test(k) ? { name: 'Частина сету', rarity: 1 } : { name: k, rarity: 0 });

/** Extra weapons, in the order of the R key (cycle). */
export const WEAPON_CYCLE = ['fist', 'sledge', 'pistol', 'shotgun', 'crowbar', 'pan', 'poker', 'extinguisher', 'snowball', 'cane'] as const;
export const EXTRA_WEAPONS = ['shotgun', 'crowbar', 'pan', 'poker', 'extinguisher'] as const;

// ---------- statuses ----------
export type StatusId = 'bleed' | 'stun' | 'blind' | 'slow' | 'cold' | 'pain' | 'hang' | 'haste' | 'coffee' | 'crash' | 'shield' | 'slip';
export const STATUS_INFO: Record<StatusId, { name: string; color: string; icon: string; bad: boolean }> = {
  bleed: { name: 'Кровотеча', color: '#e8302c', icon: '!', bad: true },
  stun: { name: 'Оглушення', color: '#ffe030', icon: '*', bad: true },
  blind: { name: 'Засліплення', color: '#ffffff', icon: 'o', bad: true },
  slow: { name: 'Сповільнення', color: '#b08040', icon: 'v', bad: true },
  cold: { name: 'Холод', color: '#7ad8ff', icon: '~', bad: true },
  pain: { name: 'Знеболювальне', color: '#9affc0', icon: '+', bad: false },
  hang: { name: 'Відходняк', color: '#a08060', icon: 'v', bad: true },
  haste: { name: 'Аскорбінка', color: '#ffb030', icon: '>', bad: false },
  coffee: { name: 'Кава', color: '#c88040', icon: '>', bad: false },
  crash: { name: 'Спад', color: '#a08060', icon: 'v', bad: true },
  shield: { name: 'Холодець', color: '#ffd0a0', icon: 'O', bad: false },
  slip: { name: 'Послизнувся', color: '#80c0ff', icon: '~', bad: true },
};
export const statusColor = (s: string): string => STATUS_INFO[s as StatusId]?.color ?? '#fff';
/** Speed multiplier of every status. */
export const STATUS_SPEED: Partial<Record<StatusId, number>> = { slow: 0.6, cold: 0.8, hang: 0.7, haste: 1.25, crash: 0.8 };
export const PAIN_DMG_MULT = 0.7;
export const BLIND_VIS = 26; // how far a blinded player sees
export const DARK_VIS = 70; // flashlight radius in a blackout
export const BLEED_DPS = 2;

// ---------- apartments ----------
export type Theme = 'plain' | 'granny' | 'student' | 'master' | 'hunter' | 'fuse';
export const THEMES: Theme[] = ['plain', 'granny', 'student', 'master', 'hunter', 'fuse'];
export const THEME_INFO: Record<Theme, { name: string; wall: string; dot: string; plate: string }> = {
  plain: { name: 'Звичайна квартира', wall: '#4a4f7a', dot: 'rgba(255,255,255,0.14)', plate: '#8a90b0' },
  granny: { name: 'Бабусина квартира', wall: '#7a5a6a', dot: 'rgba(255,200,220,0.2)', plate: '#ff9ab8' },
  student: { name: 'Студентська кімната', wall: '#3f6a6a', dot: 'rgba(160,255,240,0.16)', plate: '#6ae0d0' },
  master: { name: 'Майстерня', wall: '#555a5e', dot: 'rgba(255,220,120,0.14)', plate: '#ffb030' },
  hunter: { name: 'Квартира мисливця', wall: '#4a5a34', dot: 'rgba(200,255,140,0.14)', plate: '#9ad24a' },
  fuse: { name: 'Щитова', wall: '#3a3a44', dot: 'rgba(255,240,100,0.12)', plate: '#ffe030' },
};
/** Furniture replaced by a themed piece. */
export const THEME_FURN: Partial<Record<Theme, Record<string, string>>> = {
  granny: { nightstand: 'medcabinet', shelf: 'medcabinet' },
  student: { fridge: 'coffeemachine' },
  master: { desk: 'workbench', chest: 'toolbox' },
  hunter: { chest: 'gunsafe' },
  fuse: { wardrobe: 'fusebox' },
};
export const EXTRA_FURN_DEF: Record<string, { w: number; h: number }> = {
  medcabinet: { w: 24, h: 34 }, coffeemachine: { w: 22, h: 30 }, workbench: { w: 40, h: 26 },
  toolbox: { w: 26, h: 16 }, gunsafe: { w: 26, h: 30 }, fusebox: { w: 22, h: 30 },
};
/** Weighted loot of a theme. The empty list falls back to the common table. */
export const THEME_LOOT: Record<Theme, [string, number][]> = {
  plain: [],
  granny: [['bandage', 20], ['medkit', 10], ['painkiller', 16], ['valerian', 12], ['greenka', 12], ['mandarin', 10], ['olivier', 8], ['holodets', 7], ['stash', 4]],
  student: [['coffee', 18], ['ascorbic', 14], ['pan', 14], ['champagne', 8], ['mandarin', 14], ['petard', 10], ['poker', 6], ['ammo', 6]],
  master: [['scrap', 30], ['crowbar', 8], ['sledge', 6], ['trap_puddle', 8], ['trap_mouse', 10], ['trap_wire', 6], ['petard', 8], ['extinguisher', 6], ['key', 6]],
  hunter: [['pistol', 10], ['ammo', 24], ['shotgun', 5], ['trap_wire', 10], ['flashbang', 8], ['bandage', 8], ['key', 5]],
  fuse: [['scrap', 14], ['trap_wire', 8], ['key', 6], ['flashbang', 6], ['ammo', 8]],
};
/** Common loot table of any room and corridor. */
export const COMMON_LOOT: [string, number][] = [
  ['scrap', 26], ['ammo', 12], ['bandage', 10], ['mandarin', 10], ['medkit', 3], ['pistol', 4], ['sledge', 3],
  ['painkiller', 5], ['valerian', 3], ['greenka', 3], ['ascorbic', 3], ['coffee', 2], ['petard', 4], ['trap_puddle', 3], ['trap_mouse', 3],
  ['pan', 3], ['poker', 3], ['key', 2], ['flashbang', 2], ['holodets', 1], ['olivier', 1], ['crowbar', 1], ['trap_wire', 1], ['champagne', 1],
];
/** Reward of the airdrop and of locked apartments: rarity at least 1. */
export const RARE_LOOT: [string, number][] = [
  ['medkit', 14], ['pistol', 10], ['sledge', 6], ['shotgun', 8], ['crowbar', 7], ['extinguisher', 6], ['olivier', 8], ['holodets', 8],
  ['flashbang', 8], ['champagne', 6], ['coffee', 6], ['trap_wire', 5], ['ammo', 10], ['stash', 3],
];
export const STASH_LOOT: [string, number][] = [
  ['medkit', 3], ['olivier', 3], ['holodets', 2], ['shotgun', 2], ['coffee', 2], ['flashbang', 2], ['ammo', 3], ['champagne', 1],
];
export const LOCKED_CHANCE = 0.6; // chance that a floor has one locked apartment
export const LOCKED_BONUS_ITEMS = 1;

// ---------- traps ----------
export type TrapKind = 'puddle' | 'mouse' | 'wire' | 'peel';
export const TRAP_INFO: Record<TrapKind, { name: string; ttl: number; arm: number }> = {
  puddle: { name: 'Калюжа', ttl: 90, arm: 0.5 },
  mouse: { name: 'Мишоловка', ttl: 180, arm: 1.0 },
  wire: { name: 'Розтяжка', ttl: 180, arm: 1.0 },
  peel: { name: 'Шкірка', ttl: 60, arm: 1.0 },
};
export const TRAP_REVEAL = 36; // enemies see a trap only this close
export const MOUSE_DMG = 12;

// ---------- events ----------
export type EventKind = 'blackout' | 'stuck' | 'chimes' | 'flood';
export interface EventDef { name: string; warn: string; on: string; dur: number; weight: number }
export const EVENT_WARN = 10;
export const EVENT_DEFS: Record<EventKind, EventDef> = {
  blackout: { name: 'Відключення світла', warn: 'Скоро вимкнуть світло!', on: 'ВІДКЛЮЧЕННЯ СВІТЛА! Ліфт стоїть, шукай щитову', dur: 30, weight: 3 },
  stuck: { name: 'Ліфт застряг', warn: 'Ліфт скоро застрягне!', on: 'ЛІФТ ЗАСТРЯГ! Хто всередині, мусить битись', dur: 25, weight: 2 },
  chimes: { name: 'Опівнічні куранти', warn: 'Наближаються куранти!', on: 'КУРАНТИ! Подвійний урон, з вентиляції падають подарунки', dur: 60, weight: 3 },
  flood: { name: 'Прорвало трубу', warn: 'Десь гуде труба...', on: 'ПРОРВАЛО ТРУБУ! Усі повільніші', dur: 40, weight: 2 },
};
export const EVENT_KINDS = Object.keys(EVENT_DEFS) as EventKind[];
export const EVENT_FIRST = 100; // match seconds of the first event (counted after the preparation)
export const EVENT_GAP: [number, number] = [120, 180];
export const CHIMES_DMG_MULT = 2;
export const CHIMES_GIFT_EVERY = 10;
export const FLOOD_SPEED = 0.65;
export const STUCK_FREE_BY_CROWBAR = true;

// ---------- throwables ----------
export const THROW_INFO: Record<'flashbang' | 'petard' | 'champagne', { fuse: number; radius: number; speed: number }> = {
  flashbang: { fuse: 0.8, radius: 60, speed: 150 },
  petard: { fuse: 1.0, radius: 30, speed: 130 },
  champagne: { fuse: 0.5, radius: 42, speed: 170 },
};
export const PETARD_DMG = 14;
export const PETARD_CORE = 35;
export const PAN_PARRY = 0.3;

// ---------- bots ----------
export const MAX_BOTS = 7;
export const BOT_NAMES = ['Бот Дід', 'Бот Сусідка', 'Бот Кіт', 'Бот Ялинка', 'Бот Снігур', 'Бот Мандарин', 'Бот Куранти'];
