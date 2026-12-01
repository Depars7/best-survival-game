// Recipes as data + atomic crafting (survival-crafting Pattern 1):
// validate everything, then consume and add as one step. A craft that fails
// changes nothing — inputs are never eaten without an output.
import { RECIPES } from './config.js';
import { countItem, removeItem, addItem, fitsItem } from './inventory.js';

export { RECIPES };

export function recipeById(id) {
  return RECIPES.find((r) => r.id === id) ?? null;
}

/** Check a craft without mutating. Returns { status, recipe? }. */
export function canCraft(inv, recipeId, ctx = {}) {
  const recipe = recipeById(recipeId);
  if (!recipe) return { status: 'unknown recipe' };
  if (recipe.station === 'campfire' && !ctx.nearCampfire) {
    return { status: 'needs campfire', recipe };
  }
  for (const [item, n] of Object.entries(recipe.inputs)) {
    if (countItem(inv, item) < n) return { status: 'missing materials', recipe };
  }
  if (recipe.kind === 'item' || recipe.kind === 'cook') {
    // The output must fit after the inputs are removed (freed slots count).
    const sim = { slots: inv.slots.map((s) => (s ? { ...s } : null)) };
    for (const [item, n] of Object.entries(recipe.inputs)) removeItem(sim, item, n);
    if (!fitsItem(sim, recipe.output.id, recipe.output.count)) {
      return { status: 'no room', recipe };
    }
  }
  return { status: 'ok', recipe };
}

/**
 * Craft. Returns { status, recipe?, recipeId? }.
 * - 'ok': item/cook crafted into the bag.
 * - 'place': build recipe — materials consumed, caller opens placement mode.
 * - 'missing materials' | 'no room' | 'needs campfire' | 'unknown recipe':
 *   nothing was consumed.
 */
export function craft(inv, recipeId, ctx = {}) {
  const check = canCraft(inv, recipeId, ctx);
  if (check.status !== 'ok') return check;
  const { recipe } = check;
  for (const [item, n] of Object.entries(recipe.inputs)) removeItem(inv, item, n);
  if (recipe.kind === 'build') {
    return { status: 'place', recipe, recipeId: recipe.id };
  }
  addItem(inv, recipe.output.id, recipe.output.count);
  return { status: 'ok', recipe, recipeId: recipe.id };
}
