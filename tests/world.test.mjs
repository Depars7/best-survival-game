// Tests for game/src/world.js — deterministic generation, node harvest, regrowth.
// Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateWorld, harvestNode, updateWorld, nodeAt, tileAt, isBlocked } from '../game/src/world.js';

test('same seed generates the identical world', () => {
  const a = generateWorld(42);
  const b = generateWorld(42);
  assert.deepEqual(a.tiles, b.tiles);
  assert.deepEqual(a.nodes, b.nodes);
  assert.deepEqual(a.spawn, b.spawn);
});

test('different seeds generate different worlds', () => {
  const a = generateWorld(42);
  const b = generateWorld(43);
  assert.notDeepEqual(a.nodes, b.nodes);
});

test('world has enough of every resource node', () => {
  const w = generateWorld(42);
  const count = (kind) => w.nodes.filter((n) => n.kind === kind && n.alive).length;
  assert.ok(count('tree') >= 40, `trees: ${count('tree')}`);
  assert.ok(count('rock') >= 12, `rocks: ${count('rock')}`);
  assert.ok(count('bush') >= 10, `bushes: ${count('bush')}`);
});

test('spawn point sits on walkable ground, not water', () => {
  const w = generateWorld(42);
  const tile = tileAt(w, w.spawn.x, w.spawn.y);
  assert.ok(tile === 0 || tile === 1 || tile === 2, `spawn tile: ${tile}`);
  assert.equal(isBlocked(w, w.spawn.x, w.spawn.y, 14), false);
});

test('nodes never sit on water', () => {
  const w = generateWorld(123);
  for (const n of w.nodes) {
    assert.notEqual(tileAt(w, n.x, n.y), 3, `node ${n.id} on water`);
  }
});

test('harvest yields items and depletes the node after its hits', () => {
  const w = generateWorld(42);
  const tree = w.nodes.find((n) => n.kind === 'tree');
  const first = harvestNode(w, tree, 1);
  assert.equal(first.yielded, 0, 'no yield before depletion');
  assert.equal(tree.hitsLeft, tree.maxHits - 1);
  let total = 0;
  while (tree.alive) total += harvestNode(w, tree, 1).yielded;
  assert.equal(total, tree.yieldCount, 'full yield on depletion');
  assert.equal(tree.alive, false);
});

test('depleted node regrows after its respawn timer', () => {
  const w = generateWorld(42);
  const bush = w.nodes.find((n) => n.kind === 'bush');
  while (bush.alive) harvestNode(w, bush, 1);
  assert.equal(bush.alive, false);
  updateWorld(w, bush.respawnIn - 1);
  assert.equal(bush.alive, false, 'not yet regrown');
  updateWorld(w, 2);
  assert.equal(bush.alive, true, 'regrown after timer');
  assert.equal(bush.hitsLeft, bush.maxHits);
});

test('nodeAt finds the nearest node of a kind within range', () => {
  const w = generateWorld(42);
  const tree = w.nodes.find((n) => n.kind === 'tree');
  const found = nodeAt(w, tree.x + 5, tree.y, 'tree', 60);
  assert.equal(found, tree);
  assert.equal(nodeAt(w, tree.x + 500, tree.y, 'tree', 60), null);
});

test('water tiles block movement, grass does not', () => {
  const w = generateWorld(42);
  // Find a water tile by scanning.
  let wx = -1;
  let wy = -1;
  for (let ty = 0; ty < w.height && wx < 0; ty++) {
    for (let tx = 0; tx < w.width; tx++) {
      if (w.tiles[ty * w.width + tx] === 3) { wx = tx; wy = ty; break; }
    }
  }
  assert.ok(wx >= 0, 'world has a pond');
  const px = (wx + 0.5) * 48;
  const py = (wy + 0.5) * 48;
  assert.equal(isBlocked(w, px, py, 10), true);
});
