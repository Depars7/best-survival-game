// Emberwild — game loop and state machine.
// Title → playing → paused → dead / won. The loop owns the day clock, the
// wolf director, gathering swings, crafting, placement, particles, camera
// shake (game-feel trauma) and hit-stop. Pure modules do the rules; this
// file only wires them together and reads input.
import {
  DAY_LENGTH,
  DAY_FRACTION,
  DUSK_FRACTION,
  NIGHTS_TO_WIN,
  COMBAT,
  BUILDINGS,
  ITEMS,
  ENEMIES,
} from './config.js';
import { makeRng } from './random.js';
import { generateWorld, harvestNode, updateWorld, tileAt, isBlocked, anyNodeAt, biomeAtPoint } from './world.js';
import { createInventory, addItem, removeItem, countItem } from './inventory.js';
import { RECIPES, craft, recipeById } from './crafting.js';
import { createPlayer, updateNeeds, eat, damagePlayer, healPlayer, tryMove } from './player.js';
import { createEnemy, updateEnemy, spawnComposition, spawnPoints } from './enemies.js';
import { createInput, attachInput, moveVector, consumePress, consumeSwing, tickInput } from './input.js';
import { sfx, unlockAudio, toggleMute, isMuted } from './audio.js';
import { createRenderer, render, VIEW_W, VIEW_H, ZOOM } from './render.js';
import { applyShot } from './shots.js';

export function phaseFor(cycleT) {
  const f = cycleT / DAY_LENGTH;
  if (f < 0.04) return 'dawn';
  if (f < DAY_FRACTION) return 'day';
  if (f < DUSK_FRACTION) return 'dusk';
  return 'night';
}

export function createGame(seed) {
  const world = generateWorld(seed);
  const player = createPlayer(world.spawn.x, world.spawn.y);
  return {
    seed,
    rng: makeRng((seed ^ 0x9e3779b9) >>> 0),
    world,
    player,
    inv: createInventory(8),
    enemies: [],
    projectiles: [],
    buildings: [],
    particles: [],
    floats: [],
    toasts: [],
    seenBiomes: {},
    cycleT: 0,
    dayNumber: 1,
    phase: 'dawn',
    time: 0,
    state: 'title',
    frozen: false,
    camX: world.spawn.x, // camera CENTRE (world coords); render applies the zoom
    camY: world.spawn.y,
    trauma: 0,
    freezeT: 0,
    hasAxe: false,
    hasTorch: false,
    craftOpen: false,
    craftSelected: 0,
    placing: null,
    placingRecipe: null,
    placeValid: false,
    mouseWorld: { x: 0, y: 0 },
    rain: { active: false, t: 24, drops: [] },
    objective: 'Gather wood & stone. Craft a campfire before dark (C).',
    deathCause: '',
    lastDamage: '',
    muted: false,
    stats: { nights: 0, foesSlain: 0, wood: 0, crafts: 0, spits: 0 },
  };
}

function toast(game, text, color) {
  game.toasts.push({ text, life: 3.5, color: color ?? '#f5eeda' });
  if (game.toasts.length > 3) game.toasts.shift();
}

function floatText(game, x, y, text, color) {
  game.floats.push({ text, x, y, life: 1.4, maxLife: 1.4, color: color ?? '#f5eeda' });
}

function burst(game, x, y, color, n, speed = 90) {
  for (let i = 0; i < n; i++) {
    const a = game.rng.range(0, Math.PI * 2);
    const v = game.rng.range(speed * 0.4, speed);
    game.particles.push({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 30,
      life: 0.5,
      maxLife: 0.5,
      size: game.rng.range(2, 4.5),
      color,
    });
  }
}

function addTrauma(game, n) {
  game.trauma = Math.min(1, game.trauma + n);
}

function firesOf(game) {
  return game.buildings.filter((b) => b.kind === 'campfire').map((b) => ({ x: b.x, y: b.y, r: 175 }));
}

function nearCampfire(game) {
  return firesOf(game).some((f) => Math.hypot(f.x - game.player.x, f.y - game.player.y) < 120);
}

function killEnemy(game, e) {
  if (e.dead) return;
  e.dead = true;
  e.state = 'dead';
  game.stats.foesSlain++;
  const meat = e.cfg.meat;
  addItem(game.inv, 'meat', meat);
  floatText(game, e.x, e.y - 46, `+${meat} Raw Meat`, '#e87a8a'); // above the -25 damage float
  burst(game, e.x, e.y, '#3a3f4a', 14, 120);
  sfx.wolfDie();
  addTrauma(game, 0.55);
  game.freezeT = 0.06;
}

function blockedAt(game, x, y, r) {
  if (isBlocked(game.world, x, y, r)) return true;
  for (const b of game.buildings) {
    if (b.kind !== 'wall' && b.kind !== 'frostwall') continue;
    const dx = x - b.x;
    const dy = y - b.y;
    if (dx * dx + dy * dy < (r + 20) * (r + 20)) return true;
  }
  return false;
}

function placeValidAt(game, x, y) {
  const p = game.player;
  const d = Math.hypot(x - p.x, y - p.y);
  if (d > 140 || d < 30) return false;
  if (tileAt(game.world, x, y) === 3) return false;
  if (anyNodeAt(game.world, x, y, 34)) return false;
  for (const b of game.buildings) {
    if (Math.hypot(b.x - x, b.y - y) < 44) return false;
  }
  return true;
}

function resolveSwing(game) {
  const p = game.player;
  const aim = Math.atan2(game.mouseWorld.y - p.y, game.mouseWorld.x - p.x);
  game.aimAngle = aim; // the renderer points the axe (and the swoosh) at it
  const inCone = (tx, ty) => {
    const a = Math.atan2(ty - p.y, tx - p.x);
    let diff = Math.abs(a - aim);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    return diff < 1.3;
  };
  // Enemies first: a swing is a weapon before it is a tool.
  let targetEnemy = null;
  let bestD = 86 * 86;
  for (const e of game.enemies) {
    if (e.dead) continue;
    const dx = e.x - p.x;
    const dy = e.y - p.y;
    const d = dx * dx + dy * dy;
    if (d < bestD && inCone(e.x, e.y)) {
      bestD = d;
      targetEnemy = e;
    }
  }
  if (targetEnemy) {
    const dmg = game.hasAxe ? COMBAT.damageAxe : COMBAT.damageBare;
    targetEnemy.hp -= dmg;
    targetEnemy.flashT = 0.18;
    const ka = Math.atan2(targetEnemy.y - p.y, targetEnemy.x - p.x);
    targetEnemy.knockX = Math.cos(ka) * COMBAT.knockback;
    targetEnemy.knockY = Math.sin(ka) * COMBAT.knockback;
    floatText(game, targetEnemy.x, targetEnemy.y - 26, `-${dmg}`, '#ffb62e');
    burst(game, targetEnemy.x, targetEnemy.y, '#ffd23c', 10, 140);
    sfx.chop();
    addTrauma(game, 0.32);
    game.freezeT = 0.045;
    if (targetEnemy.hp <= 0) killEnemy(game, targetEnemy);
    return;
  }
  // Nodes: harvest the one the player actually clicked — among the nodes in
  // reach and inside the aim cone, take the closest to the mouse point.
  // (The old code took the node nearest the player, so a click on a bush
  // could harvest a nearer tree instead, or whiff entirely.)
  let node = null;
  let bestClickD = Infinity;
  for (const n of game.world.nodes) {
    if (!n.alive) continue;
    const dp = Math.hypot(n.x - p.x, n.y - p.y);
    if (dp > 86) continue;
    if (!inCone(n.x, n.y)) continue;
    const dc = Math.hypot(n.x - game.mouseWorld.x, n.y - game.mouseWorld.y);
    if (dc < bestClickD) {
      bestClickD = dc;
      node = n;
    }
  }
  if (node) {
    const res = harvestNode(game.world, node, 1);
    burst(game, node.x, node.y - 10, node.kind === 'tree' ? '#7a5230' : node.kind === 'rock' ? '#b9b9c0' : '#d94f4f', 8, 80);
    if (node.kind === 'tree') sfx.chop();
    else if (node.kind === 'rock') sfx.mine();
    else sfx.pick();
    addTrauma(game, 0.12);
    if (res.yielded > 0) {
      const leftover = addItem(game.inv, node.yieldItem, res.yielded);
      const got = res.yielded - leftover;
      if (got > 0) {
        floatText(game, node.x, node.y - 30, `+${got} ${ITEMS[node.yieldItem].name}`, '#9ec98a');
        if (node.yieldItem === 'wood') game.stats.wood += got;
      }
      if (leftover > 0) toast(game, 'Bag full!', '#e07a6a');
    }
    return;
  }
  // Swung at air: nothing.
}

function tryCraft(game, recipeId) {
  const res = craft(game.inv, recipeId, { nearCampfire: nearCampfire(game) });
  if (res.status === 'ok') {
    game.stats.crafts++;
    sfx.craft();
    toast(game, `Crafted ${res.recipe.name}`, '#9ec98a');
    game.hasAxe = countItem(game.inv, 'axe') > 0;
    game.hasTorch = countItem(game.inv, 'torch') > 0;
  } else if (res.status === 'place') {
    game.stats.crafts++;
    game.placing = res.recipeId;
    game.placingRecipe = res.recipe;
    game.craftOpen = false;
    toast(game, `${res.recipe.name} — click a spot near you to place it`, '#f5eeda');
  } else {
    sfx.error();
    const msg =
      res.status === 'missing materials'
        ? 'Not enough materials'
        : res.status === 'needs campfire'
          ? 'Cook that at a campfire'
          : res.status === 'no room'
            ? 'No room in your bag'
            : 'Cannot craft that';
    toast(game, msg, '#e07a6a');
  }
}

function refundPlacement(game) {
  if (!game.placingRecipe) return;
  for (const [id, n] of Object.entries(game.placingRecipe.inputs)) addItem(game.inv, id, n);
  game.placing = null;
  game.placingRecipe = null;
}

function updatePlaying(game, input, dt) {
  const p = game.player;
  game.time += dt;
  // Day clock and phase transitions.
  const prevPhase = game.phase;
  game.cycleT += dt;
  if (game.cycleT >= DAY_LENGTH) {
    game.cycleT -= DAY_LENGTH;
    game.dayNumber++;
    if (game.dayNumber > NIGHTS_TO_WIN) {
      game.state = 'won';
      game.stats.nights = NIGHTS_TO_WIN;
      sfx.win();
      return;
    }
  }
  game.phase = phaseFor(game.cycleT);
  if (game.phase !== prevPhase) {
    if (game.phase === 'dusk') {
      // The pack arrives at dusk — wolves first, then the round-2 kinds.
      const kinds = spawnComposition(game.dayNumber);
      const pts = spawnPoints(game.rng, p, kinds.length);
      for (let i = 0; i < kinds.length; i++) game.enemies.push(createEnemy(kinds[i], pts[i].x, pts[i].y));
      const names = { wolf: ['gloomwolf', 'gloomwolves'], pup: ['gloompup', 'gloompups'], spitter: ['spitter', 'spitters'], alpha: ['gloom alpha', 'gloom alphas'] };
      const tally = {};
      for (const k of kinds) tally[k] = (tally[k] ?? 0) + 1;
      const summary = Object.entries(tally)
        .map(([k, n]) => `${n} ${n > 1 ? names[k][1] : names[k][0]}`)
        .join(', ');
      toast(game, `Dusk — ${summary} are coming`, '#ffb62e');
    } else if (game.phase === 'night') {
      sfx.nightSting();
      toast(game, 'Night falls — the gloomwolves hunt!', '#ffb62e');
    } else if (game.phase === 'dawn') {
      game.stats.nights++;
      sfx.daySting();
      toast(game, `Dawn breaks — you survived night ${game.dayNumber - 1}!`, '#9ec98a');
    }
  }

  // Rain.
  game.rain.t -= dt;
  if (game.rain.t <= 0) {
    game.rain.active = !game.rain.active;
    game.rain.t = game.rain.active ? game.rng.range(20, 40) : game.rng.range(25, 70);
    if (game.rain.active && game.rain.drops.length === 0) {
      game.rain.drops = Array.from({ length: 90 }, () => ({
        x: game.rng.range(0, VIEW_W),
        y: game.rng.range(0, VIEW_H),
        speed: game.rng.range(420, 640),
      }));
    }
  }
  if (game.rain.active) {
    for (const d of game.rain.drops) {
      d.y += d.speed * dt;
      d.x -= 60 * dt;
      if (d.y > VIEW_H) {
        d.y = -16;
        d.x = game.rng.range(0, VIEW_W);
      }
      if (d.x < -20) d.x += VIEW_W;
    }
  }

  // Input: movement.
  const mv = moveVector(input);
  p.sprinting = input.held.has('sprint') && (mv.x !== 0 || mv.y !== 0);
  tryMove(p, mv.x, mv.y, dt, (x, y, r) => blockedAt(game, x, y, r));
  updateNeeds(p, dt, { sprinting: p.sprinting });
  if (p.hunger <= 0) game.lastDamage = 'starve';
  if (!p.alive) {
    game.state = 'dead';
    game.deathCause = game.lastDamage === 'starve' ? 'You starved in the dark.' : 'Torn apart by gloomwolves.';
    sfx.lose();
    return;
  }

  // First step into a new biome announces it (once per biome per game).
  const biome = biomeAtPoint(game.world, p.x, p.y);
  if (biome !== 'meadow' && !game.seenBiomes[biome]) {
    game.seenBiomes[biome] = true;
    toast(
      game,
      biome === 'snow'
        ? 'The snowfield — frost pines and ice.'
        : 'The scorched flats — ember crystals glint.',
      '#ffcf5c',
    );
  }

  // Swing (buffered press: an early click still fires).
  if (consumeSwing(input) && p.swingT <= 0 && !game.placing && !game.craftOpen) {
    p.swingT = COMBAT.swingTime;
    p.swingDidHit = false;
  }
  if (p.swingT > 0) {
    p.swingT = Math.max(0, p.swingT - dt);
    if (!p.swingDidHit && p.swingT <= COMBAT.swingTime - 0.23) {
      p.swingDidHit = true;
      resolveSwing(game);
    }
  }

  // Crafting panel + placement clicks.
  if (input.mouse.clicked) {
    const mx = input.mouse.x;
    const my = input.mouse.y;
    if (game.craftOpen) {
      const px = VIEW_W - 320 - 16;
      const py = 92;
      let handled = false;
      RECIPES.forEach((r, i) => {
        const ry = py + 34 + i * 52;
        if (mx >= px && mx <= px + 320 && my >= ry && my <= ry + 48) {
          game.craftSelected = i;
          tryCraft(game, r.id);
          handled = true;
        }
      });
      if (!handled && (mx < px || mx > px + 320 || my < py || my > py + 34 + RECIPES.length * 52 + 12)) {
        game.craftOpen = false;
      }
    } else if (game.placing) {
      if (game.placeValid) {
        const kind = game.placing;
        game.buildings.push({ kind, x: game.mouseWorld.x, y: game.mouseWorld.y, hp: BUILDINGS[kind]?.hp ?? 1 });
        sfx.place();
        toast(game, `${recipeById(kind).name} built`, '#9ec98a');
        game.placing = null;
        game.placingRecipe = null;
      } else {
        sfx.error();
      }
    }
  }
  if (input.mouse.rightClicked && game.placing) {
    refundPlacement(game);
    toast(game, 'Placement cancelled — materials returned', '#f5eeda');
  }
  if (game.placing) {
    game.placeValid = placeValidAt(game, game.mouseWorld.x, game.mouseWorld.y);
  }

  // Eating / bandage.
  if (consumePress(input, 'eatBerry') && eat(p, game.inv, 'berry')) sfx.eat();
  if (consumePress(input, 'eatRoast') && eat(p, game.inv, 'roast')) sfx.eat();
  if (consumePress(input, 'eatMeat') && eat(p, game.inv, 'cookedMeat')) sfx.eat();
  if (consumePress(input, 'bandage')) {
    if (removeItem(game.inv, 'bandage', 1)) {
      healPlayer(p, 25);
      sfx.eat();
      floatText(game, p.x, p.y - 30, '+25 HP', '#9ec98a');
    } else {
      sfx.error();
    }
  }
  if (consumePress(input, 'salve')) {
    if (removeItem(game.inv, 'frostSalve', 1)) {
      healPlayer(p, 40);
      sfx.eat();
      floatText(game, p.x, p.y - 30, '+40 HP', '#9ec98a');
    } else {
      sfx.error();
    }
  }
  if (consumePress(input, 'craft')) {
    if (game.placing) refundPlacement(game);
    game.craftOpen = !game.craftOpen;
  }
  if (consumePress(input, 'mute')) {
    game.muted = toggleMute();
  }

  // Enemies.
  const fires = firesOf(game);
  const ctx = { player: p, phase: game.phase, fires, walls: [], spikes: [] };
  for (const e of game.enemies) {
    if (e.dead) continue;
    const events = updateEnemy(e, ctx, dt);
    for (const ev of events) {
      if (ev.type === 'bite') {
        damagePlayer(p, ev.dmg);
        game.lastDamage = 'enemy';
        sfx.bite();
        addTrauma(game, 0.5);
        burst(game, p.x, p.y - 10, '#e05252', 8, 100);
        if (!p.alive) {
          game.state = 'dead';
          game.deathCause = 'Torn apart by gloomwolves.';
          sfx.lose();
          return;
        }
      } else if (ev.type === 'spit') {
        game.stats.spits++;
        game.projectiles.push({
          x: e.x,
          y: e.y - 8,
          vx: ev.dx * ENEMIES.spitter.spitSpeed,
          vy: ev.dy * ENEMIES.spitter.spitSpeed,
          life: 1.6,
          dmg: ENEMIES.spitter.spitDmg,
        });
        sfx.spit();
      } else if (ev.type === 'died') {
        killEnemy(game, e);
      }
    }
    // Walls block enemies; one pressed against a wall chews through it.
    for (const b of game.buildings) {
      if (b.kind !== 'wall' && b.kind !== 'frostwall') continue;
      const dx = e.x - b.x;
      const dy = e.y - b.y;
      const d = Math.hypot(dx, dy);
      if (d < 32 && d > 0.01) {
        e.x = b.x + (dx / d) * 32;
        e.y = b.y + (dy / d) * 32;
        if (e.state === 'chase' || e.state === 'attack') {
          e.wallT = (e.wallT ?? 0) + dt;
          if (e.wallT > 1.0) {
            e.wallT = 0;
            b.hp -= 10;
            burst(game, b.x, b.y - 10, '#7a5230', 6, 70);
            sfx.chop();
            if (b.hp <= 0) {
              game.buildings = game.buildings.filter((x) => x !== b);
              toast(game, 'A wall was torn down!', '#e07a6a');
            }
          }
        }
      }
    }
    // Spike + ember traps wound the first enemy that steps on one.
    for (const b of [...game.buildings]) {
      if ((b.kind !== 'spike' && b.kind !== 'emberTrap') || e.dead) continue;
      if (Math.hypot(e.x - b.x, e.y - b.y) < 28) {
        const dmg = BUILDINGS[b.kind].damage;
        e.hp -= dmg;
        e.flashT = 0.2;
        const ka = Math.atan2(e.y - b.y, e.x - b.x);
        e.knockX = Math.cos(ka) * 160;
        e.knockY = Math.sin(ka) * 160;
        floatText(game, e.x, e.y - 26, `-${dmg}`, '#ffb62e');
        burst(game, b.x, b.y - 6, b.kind === 'emberTrap' ? '#ff9a3c' : '#8a5a2e', 8, 90);
        game.buildings = game.buildings.filter((x) => x !== b);
        if (e.hp <= 0) killEnemy(game, e);
      }
    }
  }
  // Fled enemies that ran far away leave the map.
  game.enemies = game.enemies.filter((e) => {
    if (e.dead) return false;
    if (e.state === 'flee' && Math.hypot(e.x - p.x, e.y - p.y) > 950) return false;
    return true;
  });

  // Spitter globs fly straight, sting the player, and fade.
  for (const pr of game.projectiles) {
    pr.x += pr.vx * dt;
    pr.y += pr.vy * dt;
    pr.life -= dt;
    if (Math.hypot(pr.x - p.x, pr.y - p.y) < 22) {
      damagePlayer(p, pr.dmg);
      game.lastDamage = 'enemy';
      sfx.hurt();
      addTrauma(game, 0.3);
      burst(game, p.x, p.y - 10, '#7dc24a', 6, 90);
      pr.life = 0;
      if (!p.alive) {
        game.state = 'dead';
        game.deathCause = 'Torn apart by gloomwolves.';
        sfx.lose();
        return;
      }
    }
  }
  game.projectiles = game.projectiles.filter((pr) => pr.life > 0);

  updateWorld(game.world, dt);
  game.hasAxe = countItem(game.inv, 'axe') > 0;
  game.hasTorch = countItem(game.inv, 'torch') > 0;

  // Particles / floats / toasts.
  for (const pt of game.particles) {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += 60 * dt;
    pt.life -= dt;
  }
  game.particles = game.particles.filter((pt) => pt.life > 0);
  for (const f of game.floats) {
    f.y -= 30 * dt;
    f.life -= dt;
  }
  game.floats = game.floats.filter((f) => f.life > 0);
  for (const t of game.toasts) t.life -= dt;
  game.toasts = game.toasts.filter((t) => t.life > 0);

  // Objective line follows the phase.
  if (game.phase === 'dusk') game.objective = 'Dusk — night is coming. Get to your fire!';
  else if (game.phase === 'night') game.objective = `Night ${game.dayNumber} of ${NIGHTS_TO_WIN} — survive till dawn. Firelight keeps wolves off.`;
  else if (game.phase === 'dawn') game.objective = 'Dawn breaks — gather, craft, fortify.';
  else if (game.dayNumber === 2) game.objective = 'Day 2 — frostwood in the snowfield north, ember in the scorched south-east.';
  else if (game.dayNumber === 3) game.objective = 'Day 3 — the alpha hunts tonight. Fortify!';
  else game.objective = `Day ${game.dayNumber} — gather wood & stone. Craft a campfire before dark (C).`;

  // Camera follows the player; trauma shake is a visual offset only.
  const tx = p.x;
  const ty = p.y;
  const k = 1 - Math.exp(-8 * dt);
  game.camX += (tx - game.camX) * k;
  game.camY += (ty - game.camY) * k;
}

export function boot() {
  const params = new URLSearchParams(window.location.search);
  const seedParam = Number(params.get('seed') ?? '1');
  const seed = Number.isFinite(seedParam) ? seedParam : 1;
  let game = createGame(params.has('shot') ? 1337 : (seed * 7919 + 13) >>> 0);
  const canvas = document.getElementById('game');
  const renderer = createRenderer(canvas);
  const input = createInput();
  attachInput(input, canvas);

  const shot = params.get('shot');
  if (shot) {
    applyShot(game, shot);
  }

  // Debug / automation hook (read-only state for the playtest harness).
  window.__emberwild = {
    version: 'emberwild-1',
    get game() {
      return game;
    },
    start() {
      if (game.state === 'title') {
        game.state = 'playing';
        unlockAudio();
        sfx.daySting();
      }
    },
    // Spawn an enemy of `kind` at an offset from the player (playtest only).
    spawn(kind, dx, dy) {
      const e = createEnemy(kind, game.player.x + dx, game.player.y + dy);
      game.enemies.push(e);
      return e.id;
    },
  };

  let last = performance.now();
  function frame(now) {
    const rawDt = Math.min(0.1, (now - last) / 1000);
    last = now;
    // Trauma decays in real time so shake never freezes off-centre (game-feel).
    if (game.trauma > 0) game.trauma = Math.max(0, game.trauma - 1.2 * rawDt);

    if (!game.frozen) {
      // Hit-stop: the world runs at 5% speed for a beat; input still buffers.
      let simDt = rawDt;
      if (game.freezeT > 0) {
        game.freezeT -= rawDt;
        simDt = rawDt * 0.05;
      }
      game.mouseWorld.x = (input.mouse.x - VIEW_W / 2) / ZOOM + game.camX;
      game.mouseWorld.y = (input.mouse.y - VIEW_H / 2) / ZOOM + game.camY;

      if (game.state === 'title') {
        game.time += rawDt;
        if (consumePress(input, 'confirm') || input.mouse.clicked) {
          game.state = 'playing';
          unlockAudio();
          sfx.daySting();
          toast(game, 'Gather wood & stone — craft a campfire before dark', '#f5eeda');
        }
      } else if (game.state === 'playing') {
        if (consumePress(input, 'pause')) {
          game.state = 'paused';
        } else {
          updatePlaying(game, input, simDt);
        }
      } else if (game.state === 'paused') {
        if (consumePress(input, 'pause')) game.state = 'playing';
      } else if (game.state === 'dead' || game.state === 'won') {
        if (consumePress(input, 'restart')) {
          game = createGame(((Math.random() * 1e9) | 0) >>> 0);
          game.state = 'playing';
          unlockAudio();
        }
      }
      tickInput(input, rawDt);
    }

    // Camera shake offset (visual only — never moves bodies).
    const shake = game.trauma * game.trauma;
    const sx = shake * 12 * (Math.sin(game.time * 47) + Math.sin(game.time * 31) * 0.6);
    const sy = shake * 9 * (Math.sin(game.time * 39) + Math.sin(game.time * 27) * 0.6);
    const view = { ...game, camX: game.camX + sx, camY: game.camY + sy };
    render(renderer, view);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
