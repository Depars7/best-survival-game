// The bag: fixed slots, stacking items, atomic add/remove.
// Nothing here touches the DOM; the HUD reads `slots` and draws it.
import { ITEMS } from './config.js';

export function createInventory(slotCount) {
  return { slots: Array.from({ length: slotCount }, () => null) };
}

export function countItem(inv, id) {
  let total = 0;
  for (const slot of inv.slots) {
    if (slot && slot.id === id) total += slot.count;
  }
  return total;
}

function stackLimit(id) {
  return ITEMS[id]?.stack ?? 64;
}

/** How many of `id` fit right now (existing stacks first, then empty slots). */
export function fitsItem(inv, id, n) {
  const limit = stackLimit(id);
  let room = 0;
  for (const slot of inv.slots) {
    if (slot === null) room += limit;
    else if (slot.id === id) room += limit - slot.count;
  }
  return room >= n;
}

/**
 * Add up to `n` of `id`. Returns the leftover that did not fit (0 = all in).
 * Never partially fails: what fits is added, the rest is reported.
 */
export function addItem(inv, id, n) {
  let left = n;
  const limit = stackLimit(id);
  for (const slot of inv.slots) {
    if (left <= 0) break;
    if (slot && slot.id === id && slot.count < limit) {
      const take = Math.min(limit - slot.count, left);
      slot.count += take;
      left -= take;
    }
  }
  for (let i = 0; i < inv.slots.length && left > 0; i++) {
    if (inv.slots[i] === null) {
      const take = Math.min(limit, left);
      inv.slots[i] = { id, count: take };
      left -= take;
    }
  }
  return left;
}

/** Remove `n` of `id`. Returns false and changes nothing when short. */
export function removeItem(inv, id, n) {
  if (countItem(inv, id) < n) return false;
  let left = n;
  for (let i = 0; i < inv.slots.length && left > 0; i++) {
    const slot = inv.slots[i];
    if (slot && slot.id === id) {
      const take = Math.min(slot.count, left);
      slot.count -= take;
      left -= take;
      if (slot.count === 0) inv.slots[i] = null;
    }
  }
  return true;
}
