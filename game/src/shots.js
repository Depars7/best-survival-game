// Staged scenes for the screenshots: the same game, the same renderer, only
// the setup is scripted — exactly the mechanism the kit's starter uses
// (`?shot=name&seed=N`). The frame is frozen (no simulation advance) so the
// capture is stable, but every pixel comes from the game's own render path.
import { DAY_LENGTH } from './config.js';
import { addItem } from './inventory.js';
import { createEnemy } from './enemies.js';
import { phaseFor } from './main.js';

function give(game, items) {
  for (const [id, n] of Object.entries(items)) addItem(game.inv, id, n);
}

function place(game, kind, dx, dy, hp) {
  const b = { kind, x: game.player.x + dx, y: game.player.y + dy, hp: hp ?? (kind === 'wall' ? 60 : 1) };
  game.buildings.push(b);
  return b;
}

function enemyAt(game, kind, dx, dy, state, hp) {
  const e = createEnemy(kind, game.player.x + dx, game.player.y + dy);
  e.state = state;
  if (hp !== undefined) e.hp = hp;
  game.enemies.push(e);
  return e;
}

function embers(game, x, y, n) {
  for (let i = 0; i < n; i++) {
    game.particles.push({
      x: x + (i % 3 - 1) * 8,
      y: y - 6 - (i % 4) * 4,
      vx: 0,
      vy: -12,
      life: 1,
      maxLife: 1,
      size: 3,
      color: i % 2 ? '#ffd23c' : '#ff9a3c',
    });
  }
}

const SHOTS = {
  // Cover: bright midday ON THE SCORCHED FLATS. The player gathers ember
  // from a crystal at the flats' north-west edge, so the frame holds dark
  // ash on one side and green meadow on the other — the second biome the
  // round-2 dossier only mentioned in text. Campfire + walls + spike built,
  // a wolf stalking in from the green side, full HUD. The player moves
  // FIRST — the camp and the wolf are staged around the final position so
  // everything is in frame.
  day(game) {
    game.cycleT = 0.25 * DAY_LENGTH;
    game.dayNumber = 1;
    give(game, { wood: 14, stone: 9, berry: 6, meat: 1, ember: 4, axe: 1, torch: 1 });
    game.hasAxe = true;
    game.hasTorch = true;
    // The ember crystal nearest the flats' north-west edge (tile 40,30):
    // the frame then shows scorched ground beside the meadow.
    const target = { x: 40 * 48, y: 30 * 48 };
    let crystal = null;
    let bestD = Infinity;
    for (const n of game.world.nodes) {
      if (n.kind !== 'embercrystal' || !n.alive) continue;
      const d = (n.x - target.x) ** 2 + (n.y - target.y) ** 2;
      if (d < bestD) {
        bestD = d;
        crystal = n;
      }
    }
    if (crystal) {
      game.player.x = crystal.x - 52;
      game.player.y = crystal.y + 26;
      game.player.swingT = 0.25;
      game.player.facing = 1;
      game.aimAngle = Math.atan2(crystal.y - game.player.y, crystal.x - game.player.x);
    }
    place(game, 'campfire', 130, -70);
    place(game, 'wall', 190, -10);
    place(game, 'wall', 190, 50);
    place(game, 'spike', 230, 90);
    embers(game, game.player.x + 130, game.player.y - 70, 6);
    enemyAt(game, 'wolf', 330, -110, 'stalk');
    game.floats.push({ text: '+2 Ember Shard', x: game.player.x + 40, y: game.player.y - 46, life: 1.4, maxLife: 1.8, color: '#9ec98a' });
    game.toasts.push({ text: 'The scorched flats — ember crystals glint.', life: 3.5, color: '#ffcf5c' });
    game.objective = 'Day 1 — Gather ember in the scorched flats. Craft a campfire before dark (C).';
  },

  // Night 3: the full round-2 menagerie — the alpha, two pups, a spitter and
  // a wolf closing in on the campfire glow. HUD worn down.
  night(game) {
    game.cycleT = 0.85 * DAY_LENGTH;
    game.dayNumber = 3;
    game.player.hp = 70;
    game.player.hunger = 55;
    give(game, { wood: 6, stone: 4, berry: 2, meat: 2, axe: 1, torch: 1, bandage: 1 });
    game.hasAxe = true;
    game.hasTorch = true;
    place(game, 'campfire', 70, -50);
    place(game, 'wall', -60, -90);
    embers(game, game.player.x + 70, game.player.y - 50, 8);
    enemyAt(game, 'alpha', 150, 60, 'attack', 120).biteT = 0.4;
    enemyAt(game, 'pup', -190, 120, 'chase', 20);
    enemyAt(game, 'pup', 260, -160, 'chase', 20);
    enemyAt(game, 'spitter', -300, -20, 'spit', 30);
    enemyAt(game, 'wolf', 300, 100, 'chase', 45);
    game.toasts.push({ text: 'Night 3 — the alpha hunts tonight!', life: 3.5, color: '#ffb62e' });
    game.objective = 'Night 3 of 3 — survive till dawn. The alpha is here.';
  },

  // Dusk: the crafting panel open on the campfire recipe, wolf silhouette far off.
  // Weather the dossier never showed: steady rain over the dusk world.
  // The frame is frozen, so the drops are placed deterministically.
  craft(game) {
    game.cycleT = 0.66 * DAY_LENGTH;
    game.dayNumber = 1;
    give(game, { wood: 11, stone: 7, berry: 4, axe: 1 });
    game.hasAxe = true;
    place(game, 'campfire', 110, 40);
    embers(game, game.player.x + 110, game.player.y + 40, 6);
    enemyAt(game, 'wolf', -330, -180, 'stalk');
    game.rain.active = true;
    game.rain.drops = Array.from({ length: 130 }, (_, i) => ({
      x: (i * 389) % 1280,
      y: (i * 271) % 800,
      speed: 520,
    }));
    game.craftOpen = true;
    game.craftSelected = 3; // campfire
    game.toasts.push({ text: 'Crafted Wooden Axe', life: 3.5, color: '#9ec98a' });
    game.objective = 'Dusk — craft what you need before dark. (C to close)';
  },

  // Snowfield, day 2: gathering frostwood from a frost pine, an ice rock
  // near, a pup wandering the treeline. The whole frame reads as a second biome.
  snow(game) {
    game.cycleT = 0.35 * DAY_LENGTH;
    game.dayNumber = 2;
    game.player.hunger = 71;
    give(game, { wood: 4, frostwood: 6, ice: 3, stone: 5, berry: 2, axe: 1, torch: 1 });
    game.hasAxe = true;
    game.hasTorch = true;
    const pine = game.world.nodes.find((n) => n.kind === 'frostpine' && n.alive);
    if (pine) {
      game.player.x = pine.x - 54;
      game.player.y = pine.y + 24;
      game.player.swingT = 0.28;
      game.player.facing = 1;
      game.aimAngle = Math.atan2(pine.y - game.player.y, pine.x - game.player.x);
    }
    enemyAt(game, 'pup', -320, 60, 'wander');
    game.floats.push({ text: '+2 Frostwood', x: game.player.x + 40, y: game.player.y - 46, life: 1.4, maxLife: 1.8, color: '#9ec98a' });
    game.toasts.push({ text: 'The snowfield — frostwood and ice.', life: 3.5, color: '#ffcf5c' });
    game.objective = 'Day 2 — gather frostwood and ice in the snowfield.';
  },
};

/** Stage `name` on a fresh game and freeze the simulation for capture. */
export function applyShot(game, name) {
  const setup = SHOTS[name];
  if (!setup) return false;
  game.state = 'playing';
  game.time = 12; // fixed clock: sway, flames and the dial are deterministic
  setup(game);
  game.phase = phaseFor(game.cycleT); // lighting + clock label follow the staged time
  game.frozen = true;
  game.camX = game.player.x; // camera centre model
  game.camY = game.player.y;
  return true;
}

export function shotNames() {
  return Object.keys(SHOTS);
}
