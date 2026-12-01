// Enemies: one FSM per kind, driven by the per-kind config in ENEMIES.
//   wander — daytime: drift at the treeline, never approach.
//   stalk  — night, far: close the distance slowly, eyes glowing.
//   chase  — night, near: run the player down.
//   attack — in range: bite on a cooldown, then back off a step.
//   spit   — spitter only: hold range and lob a glob at the player.
//   flee   — dawn, or badly hurt: run from the player until despawn range.
// Campfire light is a wall they will not cross: they circle its edge.
// Pure logic — the renderer only draws `kind`, `state`, `x`, `y`, `facing`.
import { ENEMIES, WOLF } from './config.js';
import { makeRng } from './random.js';

let nextId = 1;

export function createEnemy(kind, x, y) {
  const cfg = ENEMIES[kind] ?? ENEMIES.wolf;
  return {
    id: nextId++,
    kind,
    cfg,
    x,
    y,
    hp: cfg.hp,
    state: 'wander',
    facing: -1,
    speed: 0,
    biteT: 0, // cooldown until the next bite
    spitT: 0, // cooldown until the next spit (spitter only)
    wanderT: 0, // time left on the current wander heading
    wanderA: 0, // current wander heading (radians)
    flashT: 0, // white hit-flash timer
    knockX: 0,
    knockY: 0,
    dead: false,
    reported: false,
  };
}

/** Round-1 alias: a wolf is an enemy of kind 'wolf'. */
export function createWolf(x, y) {
  return createEnemy('wolf', x, y);
}

function distToFire(e, fires) {
  let nearest = Infinity;
  for (const f of fires) {
    const d = Math.hypot(e.x - f.x, e.y - f.y) - f.r;
    if (d < nearest) nearest = d;
  }
  return nearest;
}

function stepToward(e, tx, ty, speed, dt) {
  const dx = tx - e.x;
  const dy = ty - e.y;
  const d = Math.hypot(dx, dy) || 1;
  e.x += (dx / d) * speed * dt;
  e.y += (dy / d) * speed * dt;
  e.facing = dx >= 0 ? 1 : -1;
}

function stepAway(e, tx, ty, speed, dt) {
  const dx = e.x - tx;
  const dy = e.y - ty;
  const d = Math.hypot(dx, dy) || 1;
  e.x += (dx / d) * speed * dt;
  e.y += (dy / d) * speed * dt;
  e.facing = dx >= 0 ? 1 : -1;
}

/**
 * Advance one enemy by `dt`. `ctx` = { player, phase, fires, walls, spikes }.
 * Returns events: [{ type: 'bite', dmg }] / [{ type: 'spit', dx, dy }] /
 * [{ type: 'died' }] (each once).
 */
export function updateEnemy(e, ctx, dt) {
  const cfg = e.cfg;
  const events = [];
  if (e.dead) return events;
  if (e.hp <= 0) {
    e.dead = true;
    e.state = 'dead';
    if (!e.reported) {
      e.reported = true;
      events.push({ type: 'died', id: e.id });
    }
    return events;
  }
  if (e.biteT > 0) e.biteT -= dt;
  if (e.spitT > 0) e.spitT -= dt;
  if (e.flashT > 0) e.flashT -= dt;
  // Knockback decay.
  if (e.knockX !== 0 || e.knockY !== 0) {
    e.x += e.knockX * dt;
    e.y += e.knockY * dt;
    e.knockX *= 0.86;
    e.knockY *= 0.86;
    if (Math.abs(e.knockX) < 5) e.knockX = 0;
    if (Math.abs(e.knockY) < 5) e.knockY = 0;
  }

  const p = ctx.player;
  const dPlayer = Math.hypot(p.x - e.x, p.y - e.y);
  const dFire = distToFire(e, ctx.fires ?? []);
  const night = ctx.phase === 'night' || ctx.phase === 'dusk';

  // Flee overrides everything: dawn, or hurt badly.
  if (ctx.phase === 'dawn' || e.hp <= cfg.fleeBelowHp) {
    e.state = 'flee';
    stepAway(e, p.x, p.y, cfg.speedFlee, dt);
    e.speed = cfg.speedFlee;
    return events;
  }

  if (!night || !p.alive) {
    // Day: drift. Pick a new heading every couple of seconds.
    e.state = 'wander';
    e.wanderT -= dt;
    if (e.wanderT <= 0) {
      e.wanderT = 1.5 + Math.random() * 2;
      e.wanderA = Math.random() * Math.PI * 2;
    }
    e.x += Math.cos(e.wanderA) * cfg.speedDay * dt;
    e.y += Math.sin(e.wanderA) * cfg.speedDay * dt;
    e.speed = cfg.speedDay;
    return events;
  }

  // Night. Fire light holds them: circle the edge, never step inside.
  if (dFire < cfg.fireEdge) {
    e.state = 'stalk';
    // Strafe around the fire: move perpendicular to the fire centre.
    const fx = ctx.fires[0].x;
    const fy = ctx.fires[0].y;
    const ang = Math.atan2(e.y - fy, e.x - fx) + 0.9 * dt;
    const r = ctx.fires[0].r + 26;
    e.x = fx + Math.cos(ang) * r;
    e.y = fy + Math.sin(ang) * r;
    e.facing = p.x >= e.x ? 1 : -1;
    e.speed = cfg.speedStalk;
    return events;
  }

  if (dPlayer <= cfg.attackRange) {
    e.state = 'attack';
    e.facing = p.x >= e.x ? 1 : -1;
    if (e.biteT <= 0) {
      e.biteT = cfg.biteCooldown;
      events.push({ type: 'bite', dmg: cfg.bite, id: e.id });
    }
    return events;
  }

  // Spitter: ranged. Hold its band, lob a glob, back off when rushed.
  if (e.kind === 'spitter') {
    if (dPlayer < 130) {
      e.state = 'chase';
      stepAway(e, p.x, p.y, cfg.speedChase, dt);
      e.speed = cfg.speedChase;
      return events;
    }
    if (dPlayer <= cfg.spitMax) {
      e.state = 'spit';
      e.facing = p.x >= e.x ? 1 : -1;
      if (dPlayer >= cfg.spitMin && e.spitT <= 0) {
        e.spitT = cfg.spitCooldown;
        const d = Math.hypot(p.x - e.x, p.y - e.y) || 1;
        events.push({ type: 'spit', id: e.id, dx: (p.x - e.x) / d, dy: (p.y - e.y) / d });
      }
      return events;
    }
    e.state = 'stalk';
    stepToward(e, p.x, p.y, cfg.speedStalk, dt);
    e.speed = cfg.speedStalk;
    return events;
  }

  if (dPlayer <= cfg.aggroRange) {
    e.state = 'chase';
    stepToward(e, p.x, p.y, cfg.speedChase, dt);
    e.speed = cfg.speedChase;
    return events;
  }
  e.state = 'stalk';
  stepToward(e, p.x, p.y, cfg.speedStalk, dt);
  e.speed = cfg.speedStalk;
  return events;
}

/** Round-1 alias: wolves update through the same FSM. */
export function updateWolf(wolf, ctx, dt) {
  return updateEnemy(wolf, ctx, dt);
}

/** How many wolves hunt on night `n` (1-based). Caps at 8. */
export function spawnPlan(nightNumber) {
  const count = Math.min(2 + nightNumber, 8);
  return Array.from({ length: count }, (_, i) => i);
}

/**
 * What actually hunts on night `n` (1-based): wolves first, then the
 * round-2 kinds. Night 1 is wolves only; pups join on night 2; spitters
 * and the alpha arrive on night 3.
 */
export function spawnComposition(nightNumber) {
  if (nightNumber <= 1) return ['wolf', 'wolf', 'wolf'];
  if (nightNumber === 2) return ['wolf', 'wolf', 'wolf', 'pup', 'pup'];
  return ['wolf', 'wolf', 'wolf', 'pup', 'pup', 'pup', 'spitter', 'spitter', 'alpha'];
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
