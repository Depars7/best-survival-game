// Gloomwolves: a small FSM with readable, telegraphed behaviour.
//   wander — daytime: drift at the treeline, never approach.
//   stalk  — night, far: close the distance slowly, eyes glowing.
//   chase  — night, near: run the player down.
//   attack — in range: bite on a cooldown, then back off a step.
//   flee   — dawn, or badly hurt: run from the player until despawn range.
// Campfire light is a wall they will not cross: they circle its edge.
// Pure logic — the renderer only draws `state`, `x`, `y`, `facing`.
import { WOLF } from './config.js';
import { makeRng } from './random.js';

let nextId = 1;

export function createWolf(x, y) {
  return {
    id: nextId++,
    x,
    y,
    hp: WOLF.hp,
    state: 'wander',
    facing: -1,
    speed: 0,
    biteT: 0, // cooldown until the next bite
    wanderT: 0, // time left on the current wander heading
    wanderA: 0, // current wander heading (radians)
    flashT: 0, // white hit-flash timer
    knockX: 0,
    knockY: 0,
    dead: false,
    reported: false,
  };
}

function distToFire(wolf, fires) {
  let nearest = Infinity;
  for (const f of fires) {
    const d = Math.hypot(wolf.x - f.x, wolf.y - f.y) - f.r;
    if (d < nearest) nearest = d;
  }
  return nearest;
}

function stepToward(wolf, tx, ty, speed, dt) {
  const dx = tx - wolf.x;
  const dy = ty - wolf.y;
  const d = Math.hypot(dx, dy) || 1;
  wolf.x += (dx / d) * speed * dt;
  wolf.y += (dy / d) * speed * dt;
  wolf.facing = dx >= 0 ? 1 : -1;
}

function stepAway(wolf, tx, ty, speed, dt) {
  const dx = wolf.x - tx;
  const dy = wolf.y - ty;
  const d = Math.hypot(dx, dy) || 1;
  wolf.x += (dx / d) * speed * dt;
  wolf.y += (dy / d) * speed * dt;
  wolf.facing = dx >= 0 ? 1 : -1;
}

/**
 * Advance one wolf by `dt`. `ctx` = { player, phase, fires, walls, spikes }.
 * Returns events: [{ type: 'bite', dmg }] and [{ type: 'died' }] (once).
 */
export function updateWolf(wolf, ctx, dt) {
  const events = [];
  if (wolf.dead) return events;
  if (wolf.hp <= 0) {
    wolf.dead = true;
    wolf.state = 'dead';
    if (!wolf.reported) {
      wolf.reported = true;
      events.push({ type: 'died', id: wolf.id });
    }
    return events;
  }
  if (wolf.biteT > 0) wolf.biteT -= dt;
  if (wolf.flashT > 0) wolf.flashT -= dt;
  // Knockback decay.
  if (wolf.knockX !== 0 || wolf.knockY !== 0) {
    wolf.x += wolf.knockX * dt;
    wolf.y += wolf.knockY * dt;
    wolf.knockX *= 0.86;
    wolf.knockY *= 0.86;
    if (Math.abs(wolf.knockX) < 5) wolf.knockX = 0;
    if (Math.abs(wolf.knockY) < 5) wolf.knockY = 0;
  }

  const p = ctx.player;
  const dPlayer = Math.hypot(p.x - wolf.x, p.y - wolf.y);
  const dFire = distToFire(wolf, ctx.fires ?? []);
  const night = ctx.phase === 'night' || ctx.phase === 'dusk';

  // Flee overrides everything: dawn, or hurt badly.
  if (ctx.phase === 'dawn' || wolf.hp <= WOLF.fleeBelowHp) {
    wolf.state = 'flee';
    stepAway(wolf, p.x, p.y, WOLF.speedFlee, dt);
    wolf.speed = WOLF.speedFlee;
    return events;
  }

  if (!night || !p.alive) {
    // Day: drift. Pick a new heading every couple of seconds.
    wolf.state = 'wander';
    wolf.wanderT -= dt;
    if (wolf.wanderT <= 0) {
      wolf.wanderT = 1.5 + Math.random() * 2;
      wolf.wanderA = Math.random() * Math.PI * 2;
    }
    wolf.x += Math.cos(wolf.wanderA) * WOLF.speedDay * dt;
    wolf.y += Math.sin(wolf.wanderA) * WOLF.speedDay * dt;
    wolf.speed = WOLF.speedDay;
    return events;
  }

  // Night. Fire light holds them: circle the edge, never step inside.
  if (dFire < 12) {
    wolf.state = 'stalk';
    // Strafe around the fire: move perpendicular to the fire centre.
    const fx = ctx.fires[0].x;
    const fy = ctx.fires[0].y;
    const ang = Math.atan2(wolf.y - fy, wolf.x - fx) + 0.9 * dt;
    const r = ctx.fires[0].r + 26;
    wolf.x = fx + Math.cos(ang) * r;
    wolf.y = fy + Math.sin(ang) * r;
    wolf.facing = p.x >= wolf.x ? 1 : -1;
    wolf.speed = WOLF.speedStalk;
    return events;
  }

  if (dPlayer <= WOLF.attackRange) {
    wolf.state = 'attack';
    wolf.facing = p.x >= wolf.x ? 1 : -1;
    if (wolf.biteT <= 0) {
      wolf.biteT = WOLF.biteCooldown;
      events.push({ type: 'bite', dmg: WOLF.bite, id: wolf.id });
    }
    return events;
  }
  if (dPlayer <= WOLF.aggroRange) {
    wolf.state = 'chase';
    stepToward(wolf, p.x, p.y, WOLF.speedChase, dt);
    wolf.speed = WOLF.speedChase;
    return events;
  }
  wolf.state = 'stalk';
  stepToward(wolf, p.x, p.y, WOLF.speedStalk, dt);
  wolf.speed = WOLF.speedStalk;
  return events;
}

/** How many wolves hunt on night `n` (1-based). Caps at 8. */
export function spawnPlan(nightNumber) {
  const count = Math.min(2 + nightNumber, 8);
  return Array.from({ length: count }, (_, i) => i);
}

/** Pick spawn points around the player, just outside the camera view. */
export function spawnPoints(rng, player, count, minR = 620, maxR = 780) {
  const pts = [];
  for (let i = 0; i < count; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(minR, maxR);
    pts.push({ x: player.x + Math.cos(a) * r, y: player.y + Math.sin(a) * r });
  }
  return pts;
}
