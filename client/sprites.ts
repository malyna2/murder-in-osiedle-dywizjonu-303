const NAMES = [
  'player_default', 'player_santa', 'player_snowman', 'player_gingerbread', 'player_reindeer', 'pet_mini_reindeer',
  'item_scrap', 'item_medkit', 'item_pistol', 'item_sledgehammer', 'item_candy_cane', 'item_snowball', 'item_gift',
  'item_bandage', 'item_mandarin', 'item_ammo', 'item_airdrop',
] as const;
export type SpriteName = (typeof NAMES)[number];
export const sprites: Partial<Record<SpriteName, HTMLImageElement>> = {};

export function loadSprites(): Promise<void> {
  return Promise.all(NAMES.map((n) => new Promise<void>((res) => {
    const img = new Image();
    img.onload = () => { sprites[n] = img; res(); };
    img.onerror = () => res(); // missing sprite: renderer falls back to rectangles
    img.src = `sprites/${n}.png`;
  }))).then(() => undefined);
}
