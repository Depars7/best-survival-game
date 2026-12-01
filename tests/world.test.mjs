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

// ---- Round 2: snowfield + scorched flats ----

import { biomeAt, biomeAtPoint, nodeRadius } from '../game/src/world.js';

test('snowfield exists in the north and scorched flats in the south-east', () => {
  const w = generateWorld(42);
  const count = (biome) => {
    let n = 0;
    for (let ty = 0; ty < w.height; ty++) {
      for (let tx = 0; tx < w.width; tx++) {
        if (biomeAt(w, tx, ty) === biome) n++;
      }
    }
    return n;
  };
  assert.ok(count('snow') >= 100, `snow tiles: ${count('snow')}`);
  assert.ok(count('scorched') >= 50, `scorched tiles: ${count('scorched')}`);
  // Snow is in the north half, scorched in the south-east quadrant.
  let snowNorth = 0;
  let scorchSE = 0;
  for (let ty = 0; ty < w.height; ty++) {
    for (let tx = 0; tx < w.width; tx++) {
      if (biomeAt(w, tx, ty) === 'snow' && ty < 20) snowNorth++;
      if (biomeAt(w, tx, ty) === 'scorched' && tx >= 30 && ty >= 20) scorchSE++;
    }
  }
  assert.ok(snowNorth > 0, 'snow sits in the north');
  assert.ok(scorchSE > 0, 'scorched sits in the south-east');
});

test('biome nodes grow on their own biome and yield biome resources', () => {
  const w = generateWorld(42);
  const count = (kind) => w.nodes.filter((n) => n.kind === kind && n.alive).length;
  assert.ok(count('frostpine') >= 10, `frost pines: ${count('frostpine')}`);
  assert.ok(count('icerock') >= 5, `ice rocks: ${count('icerock')}`);
  assert.ok(count('embercrystal') >= 6, `ember crystals: ${count('embercrystal')}`);
  for (const n of w.nodes) {
    if (n.kind === 'frostpine' || n.kind === 'icerock') {
      assert.equal(biomeAtPoint(w, n.x, n.y), 'snow', `${n.kind} ${n.id} off snow`);
      assert.notEqual(tileAt(w, n.x, n.y), 3, `${n.kind} on water`);
    }
    if (n.kind === 'embercrystal') {
      assert.equal(biomeAtPoint(w, n.x, n.y), 'scorched', `ember crystal ${n.id} off scorched`);
    }
  }
  // Yields are the biome items.
  const pine = w.nodes.find((n) => n.kind === 'frostpine');
  assert.equal(pine.yieldItem, 'frostwood');
  const ice = w.nodes.find((n) => n.kind === 'icerock');
  assert.equal(ice.yieldItem, 'ice');
  const ember = w.nodes.find((n) => n.kind === 'embercrystal');
  assert.equal(ember.yieldItem, 'ember');
});

test('frost pine harvest yields frostwood and regrows', () => {
  const w = generateWorld(42);
  const pine = w.nodes.find((n) => n.kind === 'frostpine');
  let total = 0;
  while (pine.alive) total += harvestNode(w, pine, 1).yielded;
  assert.equal(total, 2, 'frost pine yields 2 frostwood');
  updateWorld(w, pine.respawnIn + 1);
  assert.equal(pine.alive, true, 'frost pine regrows');
});

test('snow and scorched ground are walkable, ember crystals are not walls', () => {
  const w = generateWorld(42);
  // Find a snow tile whose centre is clear of every node.
  let sx = -1;
  let sy = -1;
  outer: for (let ty = 0; ty < w.height; ty++) {
    for (let tx = 0; tx < w.width; tx++) {
      if (biomeAt(w, tx, ty) !== 'snow') continue;
      const cx = (tx + 0.5) * 48;
      const cy = (ty + 0.5) * 48;
      if (w.nodes.every((n) => Math.hypot(n.x - cx, n.y - cy) > 60)) { sx = cx; sy = cy; break outer; }
    }
  }
  assert.ok(sx >= 0, 'a clear snow tile exists');
  assert.equal(isBlocked(w, sx, sy, 14), false, 'snow ground is walkable');
  const ember = w.nodes.find((n) => n.kind === 'embercrystal');
  assert.equal(isBlocked(w, ember.x, ember.y, 14), false, 'ember crystal does not block');
  assert.equal(nodeRadius('frostpine'), 20);
  assert.equal(nodeRadius('icerock'), 22);
  assert.equal(nodeRadius('embercrystal'), 14);
});
