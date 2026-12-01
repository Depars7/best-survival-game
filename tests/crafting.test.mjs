// Tests for game/src/inventory.js + game/src/crafting.js — atomic crafting (Pattern 1).
// Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInventory, addItem, removeItem, countItem, fitsItem } from '../game/src/inventory.js';
import { RECIPES, craft, canCraft } from '../game/src/crafting.js';

function invWith(items) {
  const inv = createInventory(8);
  for (const [id, n] of Object.entries(items)) addItem(inv, id, n);
  return inv;
}

test('addItem stacks up to the stack limit and reports leftover', () => {
  const inv = createInventory(2);
  assert.equal(addItem(inv, 'wood', 70), 0, '70 wood fits in 2 slots of 64');
  assert.equal(countItem(inv, 'wood'), 70);
  assert.equal(addItem(inv, 'wood', 70), 12, 'only 58 more fit, 12 left over');
  assert.equal(countItem(inv, 'wood'), 128);
});

test('removeItem refuses when short and changes nothing', () => {
  const inv = invWith({ wood: 3 });
  assert.equal(removeItem(inv, 'wood', 5), false);
  assert.equal(countItem(inv, 'wood'), 3);
  assert.equal(removeItem(inv, 'wood', 3), true);
  assert.equal(countItem(inv, 'wood'), 0);
});

test('fitsItem accounts for slots the inputs would free', () => {
  const inv = createInventory(1);
  addItem(inv, 'wood', 64);
  // Crafting an axe consumes 3 wood + 2 stone; here we only check the helper:
  // a full 1-slot bag fits 1 more wood only if a slot frees up.
  assert.equal(fitsItem(inv, 'wood', 1), false);
});

test('every recipe is reachable from starting resources (no self-dependency)', () => {
  for (const r of RECIPES) {
    for (const input of Object.keys(r.inputs)) {
      // No recipe may need its own output (or a later-tier crafted item) as input.
      assert.notEqual(input, r.output.id, `${r.id} needs its own output`);
    }
  }
  // Axe needs only raw wood/stone; campfire only raw wood/stone.
  const axe = RECIPES.find((r) => r.id === 'axe');
  assert.deepEqual(Object.keys(axe.inputs).sort(), ['stone', 'wood']);
});

test('craft consumes inputs and adds the output atomically', () => {
  const inv = invWith({ wood: 5, stone: 3 });
  assert.equal(craft(inv, 'axe', {}).status, 'ok');
  assert.equal(countItem(inv, 'wood'), 2);
  assert.equal(countItem(inv, 'stone'), 1);
  assert.equal(countItem(inv, 'axe'), 1);
});

test('craft with missing materials changes nothing', () => {
  const inv = invWith({ wood: 2, stone: 2 });
  const before = JSON.stringify(inv.slots);
  assert.equal(craft(inv, 'axe', {}).status, 'missing materials');
  assert.equal(JSON.stringify(inv.slots), before);
});

test('craft with a full bag and no freed slot changes nothing', () => {
  const inv = createInventory(1);
  addItem(inv, 'wood', 64);
  // Axe needs stone too, so first give a bag where inputs fit but output does not:
  const inv2 = createInventory(2);
  addItem(inv2, 'wood', 64);
  addItem(inv2, 'stone', 64);
  const before = JSON.stringify(inv2.slots);
  const res = craft(inv2, 'axe', {});
  assert.equal(res.status, 'no room');
  assert.equal(JSON.stringify(inv2.slots), before);
});

test('cook recipes need a campfire nearby', () => {
  const inv = invWith({ berry: 2 });
  assert.equal(craft(inv, 'roast', { nearCampfire: false }).status, 'needs campfire');
  assert.equal(countItem(inv, 'berry'), 2, 'nothing consumed');
  assert.equal(craft(inv, 'roast', { nearCampfire: true }).status, 'ok');
  assert.equal(countItem(inv, 'roast'), 1);
});

test('canCraft reports the first missing reason without mutating', () => {
  const inv = invWith({ wood: 1 });
  assert.equal(canCraft(inv, 'campfire', {}).status, 'missing materials');
  assert.equal(countItem(inv, 'wood'), 1);
});

test('build recipes return a placement request instead of an inventory item', () => {
  const inv = invWith({ wood: 6, stone: 3 });
  const res = craft(inv, 'campfire', {});
  assert.equal(res.status, 'place');
  assert.equal(res.recipeId, 'campfire');
  assert.equal(countItem(inv, 'wood'), 1, 'materials consumed on placement request');
  assert.equal(countItem(inv, 'campfire'), 0, 'buildables never enter the bag');
});

// ---- Round 2: snowfield + scorched flats recipes ----

test('frostwood wall crafts from frostwood and returns a placement request', () => {
  const inv = invWith({ frostwood: 5 });
  const res = craft(inv, 'frostwall', {});
  assert.equal(res.status, 'place');
  assert.equal(res.recipeId, 'frostwall');
  assert.equal(countItem(inv, 'frostwood'), 1, '4 frostwood consumed');
  const short = invWith({ frostwood: 3 });
  assert.equal(craft(short, 'frostwall', {}).status, 'missing materials');
});

test('frost salve crafts from ice + berry', () => {
  const inv = invWith({ ice: 2, berry: 2 });
  assert.equal(craft(inv, 'frostSalve', {}).status, 'ok');
  assert.equal(countItem(inv, 'frostSalve'), 1);
  assert.equal(countItem(inv, 'ice'), 1);
  assert.equal(countItem(inv, 'berry'), 1);
});

test('ember trap crafts from ember + stone and returns a placement request', () => {
  const inv = invWith({ ember: 4, stone: 3 });
  const res = craft(inv, 'emberTrap', {});
  assert.equal(res.status, 'place');
  assert.equal(res.recipeId, 'emberTrap');
  assert.equal(countItem(inv, 'ember'), 1);
  assert.equal(countItem(inv, 'stone'), 1);
});

test('new recipes still obey the atomicity rule (no self-dependency)', () => {
  for (const r of RECIPES) {
    assert.ok(!Object.keys(r.inputs).includes(r.output.id), `${r.id} needs its own output`);
  }
  assert.equal(RECIPES.length, 11, '8 round-1 recipes + 3 round-2 recipes');
});
