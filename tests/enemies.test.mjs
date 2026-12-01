// Tests for game/src/enemies.js — wolf FSM: wander by day, hunt at night,
// flee at dawn, avoid campfire light, bite with cooldown.
// Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWolf, updateWolf, spawnPlan } from '../game/src/enemies.js';

function ctx(over = {}) {
  return {
    player: { x: 500, y: 500, hp: 100, alive: true },
    phase: 'night',
    fires: [],
    walls: [],
    spikes: [],
    ...over,
  };
}

test('wolves wander during the day and never chase', () => {
  const w = createWolf(500, 400);
  const c = ctx({ phase: 'day', player: { x: 510, y: 410, hp: 100, alive: true } });
  for (let i = 0; i < 60; i++) updateWolf(w, c, 0.1);
  assert.equal(w.state, 'wander');
});

test('at night a wolf within aggro range switches to chase', () => {
  const w = createWolf(500, 400);
  const c = ctx({ phase: 'night' });
  updateWolf(w, c, 0.1);
  assert.equal(w.state, 'chase');
});

test('a wolf far away at night stalks instead of charging', () => {
  const w = createWolf(0, 0);
  const c = ctx({ phase: 'night' });
  updateWolf(w, c, 0.1);
  assert.equal(w.state, 'stalk');
});

test('a chasing wolf bites when it reaches the player, then cools down', () => {
  const w = createWolf(510, 500);
  const c = ctx({ phase: 'night' });
  const events = updateWolf(w, c, 0.1);
  assert.equal(w.state, 'attack');
  assert.ok(events.some((e) => e.type === 'bite' && e.dmg === 12), 'bite event fired');
  const again = updateWolf(w, c, 0.1);
  assert.ok(!again.some((e) => e.type === 'bite'), 'no bite during cooldown');
});

test('wolves keep out of campfire light', () => {
  const w = createWolf(500, 350);
  const c = ctx({ phase: 'night', fires: [{ x: 500, y: 500, r: 170 }] });
  const before = Math.hypot(w.x - 500, w.y - 500);
  for (let i = 0; i < 30; i++) updateWolf(w, c, 0.1);
  const after = Math.hypot(w.x - 500, w.y - 500);
  assert.ok(after >= before - 1, `wolf entered fire light: ${before} -> ${after}`);
  assert.notEqual(w.state, 'attack');
});

test('wolves flee at dawn and when badly hurt', () => {
  const w = createWolf(500, 400);
  const c = ctx({ phase: 'night' });
  updateWolf(w, c, 0.1);
  assert.equal(w.state, 'chase');
  updateWolf(w, ctx({ phase: 'dawn' }), 0.1);
  assert.equal(w.state, 'flee');
  const hurt = createWolf(500, 400);
  hurt.hp = 10;
  updateWolf(hurt, ctx({ phase: 'night' }), 0.1);
  assert.equal(hurt.state, 'flee');
});

test('a wolf that reaches 0 hp dies and reports it once', () => {
  const w = createWolf(500, 400);
  w.hp = 0;
  const events = updateWolf(w, ctx({ phase: 'night' }), 0.1);
  assert.equal(w.state, 'dead');
  assert.ok(events.some((e) => e.type === 'died'));
  const again = updateWolf(w, ctx({ phase: 'night' }), 0.1);
  assert.ok(!again.some((e) => e.type === 'died'), 'death reported once');
});

test('spawn plan grows with the night number and stays bounded', () => {
  assert.equal(spawnPlan(1).length, 3);
  assert.equal(spawnPlan(2).length, 4);
  assert.equal(spawnPlan(3).length, 5);
  assert.ok(spawnPlan(9).length <= 8, 'pack caps at 8');
});

// ---- Round 2: new enemy kinds (pup, spitter, alpha) ----

import { createEnemy, updateEnemy, spawnComposition } from '../game/src/enemies.js';

function enemyCtx(over = {}) {
  return {
    player: { x: 500, y: 500, hp: 100, alive: true },
    phase: 'night',
    fires: [],
    walls: [],
    spikes: [],
    ...over,
  };
}

test('spawn composition: night 1 is wolves only, pups join night 2, spitters + alpha on night 3', () => {
  assert.deepEqual(spawnComposition(1), ['wolf', 'wolf', 'wolf']);
  assert.deepEqual(spawnComposition(2), ['wolf', 'wolf', 'wolf', 'pup', 'pup']);
  const n3 = spawnComposition(3);
  assert.equal(n3.filter((k) => k === 'wolf').length, 3);
  assert.equal(n3.filter((k) => k === 'pup').length, 3);
  assert.equal(n3.filter((k) => k === 'spitter').length, 2);
  assert.equal(n3.filter((k) => k === 'alpha').length, 1);
});

test('pups are faster than wolves but bite for less', () => {
  const pup = createEnemy('pup', 500, 400);
  const wolf = createWolf(500, 400);
  assert.equal(pup.cfg.hp, 20);
  assert.ok(pup.cfg.speedChase > wolf.cfg.speedChase, 'pup outruns a wolf');
  assert.ok(pup.cfg.bite < wolf.cfg.bite, 'pup bite is weaker');
  const c = enemyCtx({ phase: 'night' });
  updateEnemy(pup, c, 0.1);
  assert.equal(pup.state, 'chase');
});

test('a pup dies to a single axe swing worth of damage', () => {
  const pup = createEnemy('pup', 500, 400);
  pup.hp -= 25;
  const events = updateEnemy(pup, enemyCtx({ phase: 'night' }), 0.1);
  assert.equal(pup.state, 'dead');
  assert.ok(events.some((e) => e.type === 'died'));
});

test('spitter holds its range and lobs a glob on cooldown', () => {
  const s = createEnemy('spitter', 500, 300); // 200 px from the player
  const c = enemyCtx({ phase: 'night' });
  const events = updateEnemy(s, c, 0.1);
  assert.equal(s.state, 'spit');
  assert.ok(events.some((e) => e.type === 'spit'), 'spit event fired');
  const spit = events.find((e) => e.type === 'spit');
  assert.ok(Math.hypot(spit.dx, spit.dy) - 1 < 0.01, 'spit direction is a unit vector');
  const again = updateEnemy(s, c, 0.1);
  assert.ok(!again.some((e) => e.type === 'spit'), 'no spit during cooldown');
});

test('spitter backs off when the player rushes it', () => {
  const s = createEnemy('spitter', 500, 450); // 50 px away
  const before = Math.hypot(s.x - 500, s.y - 500);
  updateEnemy(s, enemyCtx({ phase: 'night' }), 0.5);
  const after = Math.hypot(s.x - 500, s.y - 500);
  assert.ok(after > before, `spitter retreated: ${before} -> ${after}`);
});

test('spitter closes in when the player is beyond spit range', () => {
  const s = createEnemy('spitter', 500, 100); // 400 px away
  updateEnemy(s, enemyCtx({ phase: 'night' }), 0.1);
  assert.equal(s.state, 'stalk');
});

test('alpha is a slow, heavy hitter with 120 HP', () => {
  const a = createEnemy('alpha', 500, 400);
  assert.equal(a.cfg.hp, 120);
  assert.equal(a.cfg.bite, 20);
  assert.ok(a.cfg.speedChase < 100, 'alpha is slow');
  const c = enemyCtx({ phase: 'night' });
  updateEnemy(a, c, 0.1);
  assert.equal(a.state, 'chase');
  // A melee hit at close range bites for 20.
  const close = createEnemy('alpha', 510, 500);
  const events = updateEnemy(close, enemyCtx({ phase: 'night' }), 0.1);
  assert.equal(close.state, 'attack');
  assert.ok(events.some((e) => e.type === 'bite' && e.dmg === 20), 'alpha bite is 20');
});

test('every kind flees at dawn', () => {
  for (const kind of ['wolf', 'pup', 'spitter', 'alpha']) {
    const e = createEnemy(kind, 500, 400);
    updateEnemy(e, enemyCtx({ phase: 'dawn' }), 0.1);
    assert.equal(e.state, 'flee', `${kind} flees at dawn`);
  }
});
