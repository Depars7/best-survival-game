// The player: position, needs (hunger/HP), eating, damage, movement.
// Pure logic — no DOM, no canvas — so the tests can drive it in Node.
import {
  HP_MAX,
  HUNGER_MAX,
  HUNGER_DRAIN_PER_SEC,
  SPRINT_DRAIN_MULT,
  HUNGER_WARN_AT,
  STARVE_HP_PER_SEC,
  REGEN_HP_PER_SEC,
  REGEN_HUNGER_ABOVE,
  PLAYER_SPEED,
  PLAYER_SPRINT_MULT,
  PLAYER_RADIUS,
  FOODS,
} from './config.js';
import { removeItem } from './inventory.js';

export function createPlayer(x, y) {
  return {
    x,
    y,
    radius: PLAYER_RADIUS,
    hp: HP_MAX,
    hunger: HUNGER_MAX,
    alive: true,
    hungry: false,
    facing: 1, // -1 left, 1 right (sprite flip)
    moving: false,
    sprinting: false,
    swingT: 0, // seconds left on the current swing
    swingTarget: null, // { kind: 'node'|'wolf', ref } or null
    swingDidHit: false,
    hurtT: 0, // invulnerability flash timer after a bite
    starveAcc: 0, // fractional starvation damage accumulator
  };
}

/** Advance hunger/HP by `dt` seconds. `opts.sprinting` doubles the drain. */
export function updateNeeds(p, dt, opts = {}) {
  if (!p.alive || dt <= 0) {
    p.hungry = p.hunger < HUNGER_WARN_AT;
    return;
  }
  const drain = HUNGER_DRAIN_PER_SEC * (opts.sprinting ? SPRINT_DRAIN_MULT : 1);
  // Starvation only counts for the part of this step spent at zero hunger:
  // if the bar empties mid-step, the time before that is not starving time.
  const timeToEmpty = drain > 0 && p.hunger > 0 ? p.hunger / drain : 0;
  const starveTime = p.hunger <= 0 ? dt : Math.max(0, dt - timeToEmpty);
  p.hunger = Math.max(0, p.hunger - drain * dt);
  p.hungry = p.hunger < HUNGER_WARN_AT;
  if (p.hunger <= 0) {
    // Starvation: 1 HP every 4 s, in whole-HP ticks.
    p.starveAcc += STARVE_HP_PER_SEC * starveTime;
    const whole = Math.floor(p.starveAcc);
    if (whole > 0) {
      p.starveAcc -= whole;
      damagePlayer(p, whole);
    }
  } else if (p.hunger > REGEN_HUNGER_ABOVE && p.hp < HP_MAX) {
    p.hp = Math.min(HP_MAX, p.hp + REGEN_HP_PER_SEC * dt);
  }
  if (p.hurtT > 0) p.hurtT = Math.max(0, p.hurtT - dt);
  if (p.swingT > 0) p.swingT = Math.max(0, p.swingT - dt);
}

/** Eat `itemId` from the bag. Returns false when it is not food or absent. */
export function eat(p, inv, itemId) {
  const food = FOODS[itemId];
  if (!food) return false;
  if (!removeItem(inv, itemId, 1)) return false;
  p.hunger = Math.min(HUNGER_MAX, p.hunger + food.hunger);
  p.hp = Math.min(HP_MAX, p.hp + food.hp);
  p.hungry = p.hunger < HUNGER_WARN_AT;
  return true;
}

export function damagePlayer(p, n) {
  if (!p.alive) return;
  p.hp = Math.max(0, p.hp - n);
  p.hurtT = 0.6;
  if (p.hp <= 0) p.alive = false;
}

export function healPlayer(p, n) {
  if (!p.alive) return;
  p.hp = Math.min(HP_MAX, p.hp + n);
}

/**
 * Move with axis-separated collision: slide along a wall instead of sticking.
 * `blocked(x, y, r)` answers whether a circle at (x, y) is blocked.
 * Returns true when the player moved at all.
 */
export function tryMove(p, dx, dy, dt, blocked) {
  if (!p.alive) return false;
  const len = Math.hypot(dx, dy);
  if (len < 0.001) {
    p.moving = false;
    return false;
  }
  const speed = PLAYER_SPEED * (p.sprinting ? PLAYER_SPRINT_MULT : 1);
  const nx = dx / len;
  const ny = dy / len;
  const stepX = nx * speed * dt;
  const stepY = ny * speed * dt;
  let moved = false;
  if (!blocked(p.x + stepX, p.y, p.radius)) {
    p.x += stepX;
    moved = true;
  }
  if (!blocked(p.x, p.y + stepY, p.radius)) {
    p.y += stepY;
    moved = true;
  }
  p.moving = moved;
  if (dx !== 0) p.facing = dx > 0 ? 1 : -1;
  return moved;
}
