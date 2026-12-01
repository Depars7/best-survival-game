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
