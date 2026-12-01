// Emberwild — every tuning number in one place.
// The docs (survival-report.md) quote these numbers; change a number here and
// the docs, the HUD and the tests all read the same value.
export const TILE = 48;
export const WORLD_W = 60;
export const WORLD_H = 40;

// One full day-night cycle, in seconds of game time.
export const DAY_LENGTH = 150;
// Fraction of the cycle that is daylight (0..DAY_FRACTION), then dusk, then night.
export const DAY_FRACTION = 0.6;
export const DUSK_FRACTION = 0.72;
export const NIGHTS_TO_WIN = 3;

export const HP_MAX = 100;
export const HUNGER_MAX = 100;
// A full hunger bar lasts about two days (300 s) of normal activity.
export const HUNGER_DRAIN_PER_SEC = HUNGER_MAX / 300;
export const SPRINT_DRAIN_MULT = 2.1;
export const HUNGER_WARN_AT = 30;
// Starvation: 1 HP every 4 s once hunger hits 0.
export const STARVE_HP_PER_SEC = 0.25;
// Well-fed regen: +2 HP/s while hunger stays above 60.
export const REGEN_HP_PER_SEC = 2;
export const REGEN_HUNGER_ABOVE = 60;

export const PLAYER_SPEED = 165; // px/s walking
export const PLAYER_SPRINT_MULT = 1.45;
export const PLAYER_RADIUS = 14;

// Items: stack limits and what the HUD calls them.
export const ITEMS = {
  wood: { name: 'Wood', stack: 64 },
  stone: { name: 'Stone', stack: 64 },
  berry: { name: 'Berry', stack: 64 },
  meat: { name: 'Raw Meat', stack: 64 },
  axe: { name: 'Wooden Axe', stack: 1 },
  torch: { name: 'Torch', stack: 1 },
  bandage: { name: 'Bandage', stack: 16 },
  roast: { name: 'Roast Berry', stack: 64 },
  cookedMeat: { name: 'Cooked Meat', stack: 64 },
  // Snowfield + scorched flats resources.
  frostwood: { name: 'Frostwood', stack: 64 },
  ice: { name: 'Ice Shard', stack: 64 },
  ember: { name: 'Ember Shard', stack: 64 },
  frostSalve: { name: 'Frost Salve', stack: 16 },
};

// Food values: hunger restored, then HP restored.
export const FOODS = {
  berry: { hunger: 18, hp: 0 },
  roast: { hunger: 30, hp: 5 },
  meat: { hunger: 10, hp: 0 },
  cookedMeat: { hunger: 45, hp: 10 },
};

// Recipes. kind: 'item' goes to the bag, 'cook' needs a campfire nearby,
// 'build' consumes materials and hands the game a placement ghost.
export const RECIPES = [
  { id: 'axe', name: 'Wooden Axe', kind: 'item', inputs: { wood: 3, stone: 2 }, output: { id: 'axe', count: 1 }, blurb: 'Chop twice as fast, hit twice as hard.' },
  { id: 'torch', name: 'Torch', kind: 'item', inputs: { wood: 2 }, output: { id: 'torch', count: 1 }, blurb: 'Carry light. Wolves keep their distance.' },
  { id: 'bandage', name: 'Bandage', kind: 'item', inputs: { berry: 2 }, output: { id: 'bandage', count: 1 }, blurb: 'Press 4 to heal 25 HP.' },
  { id: 'campfire', name: 'Campfire', kind: 'build', inputs: { wood: 5, stone: 3 }, output: { id: 'campfire', count: 1 }, blurb: 'Light, warmth, and a place to cook. Wolves avoid it.' },
  { id: 'wall', name: 'Wooden Wall', kind: 'build', inputs: { wood: 4 }, output: { id: 'wall', count: 1 }, blurb: 'Blocks wolves. They chew through it, slowly.' },
  { id: 'spike', name: 'Spike Trap', kind: 'build', inputs: { wood: 3, stone: 2 }, output: { id: 'spike', count: 1 }, blurb: 'Wounds the first wolf that steps on it.' },
  { id: 'roast', name: 'Roast Berries', kind: 'cook', station: 'campfire', inputs: { berry: 1 }, output: { id: 'roast', count: 1 }, blurb: 'Warm food, worth more than raw berries.' },
  { id: 'cookMeat', name: 'Cook Wolf Meat', kind: 'cook', station: 'campfire', inputs: { meat: 1 }, output: { id: 'cookedMeat', count: 1 }, blurb: 'The hunt feeds you back.' },
  // Snowfield + scorched flats recipes (round 2).
  { id: 'frostwall', name: 'Frostwood Wall', kind: 'build', inputs: { frostwood: 4 }, output: { id: 'frostwall', count: 1 }, blurb: 'Pale, hard as stone. Holds 100 HP.' },
  { id: 'frostSalve', name: 'Frost Salve', kind: 'item', inputs: { ice: 1, berry: 1 }, output: { id: 'frostSalve', count: 1 }, blurb: 'Press 5 to heal 40 HP.' },
  { id: 'emberTrap', name: 'Ember Trap', kind: 'build', inputs: { ember: 3, stone: 2 }, output: { id: 'emberTrap', count: 1 }, blurb: 'A crystal that bites back — 30 damage.' },
];

// Gathering: hits to deplete a node, yield on depletion, regrow delay.
export const GATHER = {
  tree: { item: 'wood', hits: 3, yield: 2, respawn: 60, label: 'Pine' },
  rock: { item: 'stone', hits: 4, yield: 2, respawn: 90, label: 'Rock' },
  bush: { item: 'berry', hits: 1, yield: 3, respawn: 45, label: 'Berry Bush' },
  // Snowfield nodes.
  frostpine: { item: 'frostwood', hits: 3, yield: 2, respawn: 60, label: 'Frost Pine' },
  icerock: { item: 'ice', hits: 4, yield: 2, respawn: 90, label: 'Ice Rock' },
  // Scorched flats node.
  embercrystal: { item: 'ember', hits: 2, yield: 2, respawn: 75, label: 'Ember Crystal' },
};

// Biomes (round 2). Tile ids: 5 snow, 6 snow (dark), 7 scorched, 8 scorched (dark).
// Snowfield: ellipse in the north; scorched flats: ellipse in the south-east.
export const SNOW = { cx: 30, cy: 2, rx: 24, ry: 5.5 };
export const SCORCH = { cx: 48, cy: 34, rx: 10, ry: 5 };

// Enemies. `fireEdge`: how close to a campfire edge the kind will go before it
// starts circling instead of closing in (0 = it will step into the light).
// `meat`: raw meat dropped on death. `spit*`: ranged attack (spitter only).
export const ENEMIES = {
  wolf: {
    hp: 45, speedDay: 42, speedStalk: 70, speedChase: 118, speedFlee: 150,
    bite: 12, biteCooldown: 1.0, aggroRange: 300, stalkRange: 520, attackRange: 30,
    fireAvoidRadius: 175, fireEdge: 12, fleeBelowHp: 15, meat: 2, scale: 1,
  },
  pup: {
    hp: 20, speedDay: 60, speedStalk: 95, speedChase: 168, speedFlee: 180,
    bite: 6, biteCooldown: 0.7, aggroRange: 340, stalkRange: 520, attackRange: 26,
    fireAvoidRadius: 175, fireEdge: 0, fleeBelowHp: 6, meat: 1, scale: 0.62,
  },
  spitter: {
    hp: 30, speedDay: 40, speedStalk: 60, speedChase: 70, speedFlee: 150,
    bite: 8, biteCooldown: 1.2, aggroRange: 420, stalkRange: 520, attackRange: 26,
    fireAvoidRadius: 175, fireEdge: 20, fleeBelowHp: 10, meat: 1, scale: 0.95,
    spitMin: 150, spitMax: 280, spitCooldown: 2.6, spitSpeed: 260, spitDmg: 8,
  },
  alpha: {
    hp: 120, speedDay: 40, speedStalk: 60, speedChase: 88, speedFlee: 150,
    bite: 20, biteCooldown: 1.4, aggroRange: 340, stalkRange: 520, attackRange: 34,
    fireAvoidRadius: 175, fireEdge: 12, fleeBelowHp: 30, meat: 4, scale: 1.6,
  },
};

// Wolves (kept as the alias the round-1 tests import).
export const WOLF = ENEMIES.wolf;

// Player combat.
export const COMBAT = {
  swingTime: 0.45, // seconds per swing
  swingReach: 64, // px from the player
  damageBare: 12,
  damageAxe: 25,
  knockback: 130, // px/s shove on hit
};

// Buildings.
export const BUILDINGS = {
  campfire: { hp: Infinity, lightRadius: 175, label: 'Campfire' },
  wall: { hp: 60, label: 'Wooden Wall' },
  spike: { hp: 1, damage: 18, label: 'Spike Trap' },
  frostwall: { hp: 100, label: 'Frostwood Wall' },
  emberTrap: { hp: 1, damage: 30, label: 'Ember Trap' },
};
