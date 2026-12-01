// The valley: deterministic terrain + resource nodes from a seed.
// Tile ids: 0 grass, 1 grass (dark variant), 2 dirt path, 3 water, 4 sand
// shore, 5 snow, 6 snow (dark variant), 7 scorched, 8 scorched (dark).
// Biomes (round 2): a snowfield in the north (frost pines + ice rocks) and
// scorched flats in the south-east (ember crystals).
// Nodes: trees, rocks, berry bushes. Depleted nodes regrow on a timer so the
// map is never stripped bare (survival-crafting gotcha: no regrowth, players quit).
import { TILE, WORLD_W, WORLD_H, GATHER, SNOW, SCORCH } from './config.js';
import { makeRng } from './random.js';

/** Collision radius of a node by kind (bushes + ember crystals are walkable). */
export function nodeRadius(kind) {
  if (kind === 'rock' || kind === 'icerock') return 22;
  if (kind === 'tree' || kind === 'frostpine') return 20;
  if (kind === 'embercrystal') return 14;
  return 16;
}

/** Biome of a tile: 'snow' | 'scorched' | 'meadow'. Water/sand read as meadow. */
export function biomeAt(world, tx, ty) {
  const t = world.tiles[ty * world.width + tx];
  if (t === 5 || t === 6) return 'snow';
  if (t === 7 || t === 8) return 'scorched';
  return 'meadow';
}

/** Biome under a world point (pixel coords). */
export function biomeAtPoint(world, x, y) {
  const tx = Math.floor(x / TILE);
  const ty = Math.floor(y / TILE);
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) return 'meadow';
  return biomeAt(world, tx, ty);
}

export function tileAt(world, x, y) {
  const tx = Math.floor(x / TILE);
  const ty = Math.floor(y / TILE);
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) return 3; // off-map reads as water: blocked
  return world.tiles[ty * world.width + tx];
}

/** True when a circle of radius `r` at (x, y) overlaps water or a solid node. */
export function isBlocked(world, x, y, r) {
  if (tileAt(world, x, y) === 3) return true;
  const tx0 = Math.floor((x - r) / TILE);
  const tx1 = Math.floor((x + r) / TILE);
  const ty0 = Math.floor((y - r) / TILE);
  const ty1 = Math.floor((y + r) / TILE);
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) return true;
      if (world.tiles[ty * world.width + tx] === 3) {
        // Water tile: block only if the circle really reaches into it.
        const cx = Math.max(tx * TILE, Math.min(x, tx * TILE + TILE));
        const cy = Math.max(ty * TILE, Math.min(y, ty * TILE + TILE));
        if ((x - cx) * (x - cx) + (y - cy) * (y - cy) < r * r) return true;
      }
    }
  }
  for (const n of world.nodes) {
    if (!n.alive || n.kind === 'bush' || n.kind === 'embercrystal') continue;
    const dx = x - n.x;
    const dy = y - n.y;
    const rr = r + n.r * 0.55;
    if (dx * dx + dy * dy < rr * rr) return true;
  }
  return false;
}

/** Nearest living node of `kind` within `maxDist` px of (x, y), or null. */
export function nodeAt(world, x, y, kind, maxDist) {
  let best = null;
  let bestD = maxDist * maxDist;
  for (const n of world.nodes) {
    if (!n.alive || n.kind !== kind) continue;
    const dx = n.x - x;
    const dy = n.y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

/** Nearest living node of any kind within `maxDist` px, or null. */
export function anyNodeAt(world, x, y, maxDist) {
  let best = null;
  let bestD = maxDist * maxDist;
  for (const n of world.nodes) {
    if (!n.alive) continue;
    const dx = n.x - x;
    const dy = n.y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

/**
 * Hit a node once. Returns { yielded } — items granted when the node depletes.
 * A depleted node starts its regrow timer; updateWorld brings it back.
 */
export function harvestNode(world, node, hits = 1) {
  if (!node.alive) return { yielded: 0 };
  node.hitsLeft -= hits;
  if (node.hitsLeft > 0) return { yielded: 0 };
  node.alive = false;
  node.respawnIn = node.respawn;
  return { yielded: node.yieldCount };
}

/** Advance regrow timers; a node whose timer hits 0 comes back at full hits. */
export function updateWorld(world, dt) {
  for (const n of world.nodes) {
    if (n.alive) continue;
    n.respawnIn -= dt;
    if (n.respawnIn <= 0) {
      n.alive = true;
      n.hitsLeft = n.maxHits;
      n.respawnIn = 0;
    }
  }
}

export function generateWorld(seed) {
  const rng = makeRng(seed);
  const width = WORLD_W;
  const height = WORLD_H;
  const tiles = new Uint8Array(width * height);
  // Base grass with a darker variant scattered for texture.
  for (let i = 0; i < tiles.length; i++) {
    tiles[i] = rng.chance(0.24) ? 1 : 0;
  }
  // A pond in the north-west, with a sand shore ring.
  const pond = { x: rng.int(9, 14), y: rng.int(6, 10), rx: rng.int(4, 6), ry: rng.int(3, 4) };
  for (let ty = 0; ty < height; ty++) {
    for (let tx = 0; tx < width; tx++) {
      const dx = (tx - pond.x) / pond.rx;
      const dy = (ty - pond.y) / pond.ry;
      const d = dx * dx + dy * dy;
      if (d <= 1) tiles[ty * width + tx] = 3;
      else if (d <= 1.35) tiles[ty * width + tx] = 4;
    }
  }
  // Snowfield in the north + scorched flats in the south-east. Painted after
  // the pond and never over water or sand.
  const paintBiome = (shape, baseId) => {
    for (let ty = 0; ty < height; ty++) {
      for (let tx = 0; tx < width; tx++) {
        const dx = (tx - shape.cx) / shape.rx;
        const dy = (ty - shape.cy) / shape.ry;
        if (dx * dx + dy * dy > 1) continue;
        const cur = tiles[ty * width + tx];
        if (cur === 3 || cur === 4) continue;
        tiles[ty * width + tx] = rng.chance(0.24) ? baseId + 1 : baseId;
      }
    }
  };
  paintBiome(SNOW, 5);
  paintBiome(SCORCH, 7);
  // A dirt path from the spawn clearing to the pond, for readability.
  const spawn = { x: (width / 2 + 0.5) * TILE, y: (height / 2 + 0.5) * TILE };
  const pathTx = Math.floor(spawn.x / TILE);
  const pathTy = Math.floor(spawn.y / TILE);
  let px = pathTx;
  let py = pathTy;
  while (px > pond.x + 2 || py > pond.y + 2) {
    if (tiles[py * width + px] !== 3) tiles[py * width + px] = 2;
    if (rng.chance(0.5) && px > pond.x + 2) px--;
    else if (py > pond.y + 2) py--;
  }

  // Nodes: forest clusters, rock outcrops, berry thickets. Keep the spawn
  // clearing (radius 3 tiles) empty so the player starts in the open.
  const nodes = [];
  let id = 0;
  const clearOfSpawn = (x, y, r) => {
    const dx = x - spawn.x;
    const dy = y - spawn.y;
    return dx * dx + dy * dy > r * r;
  };
  const place = (kind, count, cluster) => {
    let placed = 0;
    let guard = 0;
    while (placed < count && guard++ < count * 40) {
      let x;
      let y;
      if (cluster) {
        const cx = rng.range(2, width - 2) * TILE;
        const cy = rng.range(2, height - 2) * TILE;
        x = cx + rng.range(-140, 140);
        y = cy + rng.range(-140, 140);
      } else {
        x = rng.range(1.5, width - 1.5) * TILE;
        y = rng.range(1.5, height - 1.5) * TILE;
      }
      if (tileAt({ width, height, tiles }, x, y) === 3) continue;
      if (!clearOfSpawn(x, y, 3 * TILE)) continue;
      if (nodes.some((n) => (n.x - x) ** 2 + (n.y - y) ** 2 < 46 * 46)) continue;
      const spec = GATHER[kind];
      nodes.push({
        id: id++,
        kind,
        x,
        y,
        r: nodeRadius(kind),
        maxHits: spec.hits,
        hitsLeft: spec.hits,
        yieldItem: spec.item,
        yieldCount: spec.yield,
        respawn: spec.respawn,
        respawnIn: 0,
        alive: true,
        sway: rng.range(0, Math.PI * 2),
      });
      placed++;
    }
  };
  // Same as place(), but the node must land on a tile of `biome`.
  const placeOn = (kind, count, biome) => {
    let placed = 0;
    let guard = 0;
    while (placed < count && guard++ < count * 60) {
      const x = rng.range(1.5, width - 1.5) * TILE;
      const y = rng.range(1.5, height - 1.5) * TILE;
      const tx = Math.floor(x / TILE);
      const ty = Math.floor(y / TILE);
      if (biomeAt({ width, height, tiles }, tx, ty) !== biome) continue;
      if (!clearOfSpawn(x, y, 3 * TILE)) continue;
      if (nodes.some((n) => (n.x - x) ** 2 + (n.y - y) ** 2 < 46 * 46)) continue;
      const spec = GATHER[kind];
      nodes.push({
        id: id++,
        kind,
        x,
        y,
        r: nodeRadius(kind),
        maxHits: spec.hits,
        hitsLeft: spec.hits,
        yieldItem: spec.item,
        yieldCount: spec.yield,
        respawn: spec.respawn,
        respawnIn: 0,
        alive: true,
        sway: rng.range(0, Math.PI * 2),
      });
      placed++;
    }
    return placed;
  };
  place('tree', 64, true);
  place('rock', 18, false);
  place('bush', 16, true);
  placeOn('frostpine', 18, 'snow');
  placeOn('icerock', 8, 'snow');
  placeOn('embercrystal', 10, 'scorched');

  // A few starter nodes near spawn so the first minute teaches gathering.
  const starters = [
    { kind: 'tree', dx: 90, dy: -40 },
    { kind: 'tree', dx: -110, dy: 60 },
    { kind: 'bush', dx: 60, dy: 110 },
    { kind: 'rock', dx: -70, dy: -120 },
  ];
  for (const s of starters) {
    const spec = GATHER[s.kind];
    nodes.push({
      id: id++,
      kind: s.kind,
      x: spawn.x + s.dx,
      y: spawn.y + s.dy,
      r: s.kind === 'tree' ? 20 : s.kind === 'rock' ? 22 : 16,
      maxHits: spec.hits,
      hitsLeft: spec.hits,
      yieldItem: spec.item,
      yieldCount: spec.yield,
      respawn: spec.respawn,
      respawnIn: 0,
      alive: true,
      sway: rng.range(0, Math.PI * 2),
    });
  }

  return { width, height, tiles, nodes, spawn, pond, seed };
}
