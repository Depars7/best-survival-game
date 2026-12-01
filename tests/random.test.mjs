// Tests for game/src/random.js — seeded RNG must be deterministic.
// Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32, makeRng } from '../game/src/random.js';

test('mulberry32: same seed reproduces the same sequence', () => {
  const a = mulberry32(1234);
  const b = mulberry32(1234);
  for (let i = 0; i < 100; i++) assert.equal(a(), b());
});

test('mulberry32: different seeds diverge immediately', () => {
  const a = mulberry32(1)();
  const b = mulberry32(2)();
  assert.notEqual(a, b);
});

test('mulberry32: values stay in [0, 1)', () => {
  const rng = mulberry32(99);
  for (let i = 0; i < 1000; i++) {
    const v = rng();
    assert.ok(v >= 0 && v < 1, `out of range: ${v}`);
  }
});

test('makeRng.int stays inside [min, max] inclusive', () => {
  const rng = makeRng(7);
  for (let i = 0; i < 500; i++) {
    const v = rng.int(3, 9);
    assert.ok(Number.isInteger(v) && v >= 3 && v <= 9, `bad int: ${v}`);
  }
});

test('makeRng.pick returns a member of the array', () => {
  const rng = makeRng(7);
  const arr = ['a', 'b', 'c'];
  for (let i = 0; i < 50; i++) assert.ok(arr.includes(rng.pick(arr)));
});

test('makeRng.chance(0) never fires, chance(1) always fires', () => {
  const rng = makeRng(7);
  for (let i = 0; i < 50; i++) {
    assert.equal(rng.chance(0), false);
    assert.equal(rng.chance(1), true);
  }
});
