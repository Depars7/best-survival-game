// Emberwild playtest: drives the REAL game in headless Chromium with REAL
// keyboard/mouse events (CDP Input domain) and reads state back through the
// window.__emberwild hook. Two modes:
//   node tools/playtest.mjs shots   — capture the 4 staged screenshots
//   node tools/playtest.mjs play    — full interactive playtest with asserts
// Anything that uses the debug hook to set state (clock jumps, hunger) is
// labelled HOOK in the log; everything else is genuine input.
import { spawn } from 'node:child_process';
import { statSync, mkdirSync } from 'node:fs';
import { launch, sleep } from './cdp.mjs';
import { ZOOM, VIEW_W, VIEW_H } from '../game/src/render.js';
import { TILE } from '../game/src/config.js';

const MODE = process.argv[2] ?? 'play';
const ROOT = new URL('..', import.meta.url).pathname;
const SHOTS_DIR = `${ROOT}screenshots`;
mkdirSync(SHOTS_DIR, { recursive: true });

let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
}

async function keysDown(cdp, keys) {
  for (const [code, key, vk] of keys) await cdp.key(code, key, vk, 'keyDown');
}
async function keysUp(cdp, keys) {
  for (const [code, key, vk] of keys) await cdp.key(code, key, vk, 'keyUp');
}
const K = {
  W: ['KeyW', 'w', 87],
  A: ['KeyA', 'a', 65],
  S: ['KeyS', 's', 83],
  D: ['KeyD', 'd', 68],
};

/** Steer the player toward (tx, ty) with real held keys. Returns px distance left. */
async function walkTo(cdp, tx, ty, timeoutMs = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const s = await cdp.evaluate(`(() => { const g = window.__emberwild.game; return { x: g.player.x, y: g.player.y }; })()`);
    const dx = tx - s.x;
    const dy = ty - s.y;
    const d = Math.hypot(dx, dy);
    if (d < 78) return d;
    const keys = [];
    if (dy < -14) keys.push(K.W);
    else if (dy > 14) keys.push(K.S);
    if (dx < -14) keys.push(K.A);
    else if (dx > 14) keys.push(K.D);
    await keysDown(cdp, keys);
    await sleep(220);
    await keysUp(cdp, keys);
    await sleep(60);
  }
  const s = await cdp.evaluate(`(() => { const g = window.__emberwild.game; return { x: g.player.x, y: g.player.y }; })()`);
  return Math.hypot(tx - s.x, ty - s.y);
}

async function screenPosOf(cdp, wx, wy) {
  // World → screen with the camera centre + zoom (same math as the renderer).
  return cdp.evaluate(`(() => { const g = window.__emberwild.game; return { x: (${wx} - g.camX) * ${ZOOM} + ${VIEW_W} / 2, y: (${wy} - g.camY) * ${ZOOM} + ${VIEW_H} / 2 }; })()`);
}

async function swingAt(cdp, wx, wy, times = 1) {
  for (let i = 0; i < times; i++) {
    const sp = await screenPosOf(cdp, wx, wy);
    await cdp.click(sp.x, sp.y);
    await sleep(650);
  }
}

async function main() {
  const server = spawn(process.execPath, [`${ROOT}tools/serve.mjs`, '8931'], { stdio: 'ignore' });
  await sleep(700);
  const cdp = await launch('http://127.0.0.1:8931/index.html', 9223);
  try {
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    // Re-navigate so every request (document + modules) is captured by the
    // Network domain enabled above.
    await cdp.send('Page.navigate', { url: 'http://127.0.0.1:8931/index.html' });
    await sleep(1500);

    if (MODE === 'shots') {
      const shots = [
        ['1-day', 'day'],
        ['2-night', 'night'],
        ['3-craft', 'craft'],
        ['4-snow', 'snow'],
      ];
      for (const [name, shot] of shots) {
        await cdp.send('Page.navigate', { url: `http://127.0.0.1:8931/index.html?shot=${shot}&seed=1` });
        await sleep(1600);
        const st = await cdp.evaluate(`(() => { const g = window.__emberwild.game; return { frozen: g.frozen, state: g.state, phase: g.phase, enemies: g.enemies.length, buildings: g.buildings.length, wood: g.inv.slots.reduce((a, s) => a + (s && s.id === 'wood' ? s.count : 0), 0) }; })()`);
        check(`shot ${shot}: frozen staged scene`, st.frozen === true && st.state === 'playing', JSON.stringify(st));
        if (shot === 'day') {
          // Round 3: the cover must show the scorched flats AND the meadow
          // in one frame — count the tiles inside the camera view.
          const mix = await cdp.evaluate(`(() => { const g = window.__emberwild.game; const hw = ${VIEW_W} / 2 / ${ZOOM}; const hh = ${VIEW_H} / 2 / ${ZOOM}; const tx0 = Math.max(0, Math.floor((g.camX - hw) / ${TILE})); const tx1 = Math.min(g.world.width - 1, Math.floor((g.camX + hw) / ${TILE})); const ty0 = Math.max(0, Math.floor((g.camY - hh) / ${TILE})); const ty1 = Math.min(g.world.height - 1, Math.floor((g.camY + hh) / ${TILE})); let scorched = 0, meadow = 0, other = 0; for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) { const t = g.world.tiles[ty * g.world.width + tx]; if (t === 7 || t === 8) scorched++; else if (t === 0 || t === 1) meadow++; else other++; } const total = scorched + meadow + other; return { scorched, meadow, total }; })()`);
          const sPct = mix.total ? mix.scorched / mix.total : 0;
          const mPct = mix.total ? mix.meadow / mix.total : 0;
          check('shot day: scorched + meadow both in frame', sPct >= 0.15 && mPct >= 0.15, `scorched=${(sPct * 100).toFixed(0)}% meadow=${(mPct * 100).toFixed(0)}%`);
        }
        if (shot === 'craft') {
          // Round 3: weather the dossier never showed — rain must be on.
          const raining = await cdp.evaluate(`window.__emberwild.game.rain.active === true`);
          check('shot craft: rain active (weather)', raining === true);
        }
        const path = `${SHOTS_DIR}/${name}.jpg`;
        await cdp.screenshot(path, 85);
        const size = statSync(path).size;
        check(`shot ${shot}: file ≤256 KiB`, size <= 262144, `${size} bytes`);
        console.log(`      ${path} (${size} B) enemies=${st.enemies} buildings=${st.buildings} wood=${st.wood}`);
      }
      check('no console errors across shots', cdp.consoleErrors.length === 0, cdp.consoleErrors.join(' | '));
      const external = cdp.requests.filter((u) => !u.startsWith('http://127.0.0.1:8931'));
      check('no network requests outside game/', external.length === 0, external.join(', '));
      return;
    }

    // ---- PLAY MODE ----
    const hasHook = await cdp.evaluate(`!!window.__emberwild`);
    check('game boots, __emberwild hook present', hasHook === true);
    let st = await cdp.evaluate(`(() => { const g = window.__emberwild.game; return { state: g.state, hp: g.player.hp, hunger: g.player.hunger }; })()`);
    check('title screen shows first', st.state === 'title', JSON.stringify(st));
    await cdp.screenshot(`${ROOT}tools/play-title.jpg`, 85);

    // Start with Enter.
    await cdp.tapKey('Enter', 'Enter', 13);
    await sleep(400);
    st = await cdp.evaluate(`window.__emberwild.game.state`);
    check('Enter starts the game', st === 'playing');

    // Movement: hold D and confirm the player actually walks right.
    const x0 = await cdp.evaluate(`window.__emberwild.game.player.x`);
    await cdp.holdKey('KeyD', 'd', 68, 600);
    await sleep(200);
    const x1 = await cdp.evaluate(`window.__emberwild.game.player.x`);
    check('holding D walks the player right', x1 - x0 > 30, `dx=${Math.round(x1 - x0)}px`);

    // Gather loop: walk to the nearest alive node of a kind and swing at it
    // until the target amount of its item is in the bag.
    async function gather(kind, itemId, target, swingsPerNode) {
      const t0 = Date.now();
      while (Date.now() - t0 < 90000) {
        const count = await cdp.evaluate(`(() => { const g = window.__emberwild.game; return g.inv.slots.reduce((a, s) => a + (s && s.id === '${itemId}' ? s.count : 0), 0); })()`);
        if (count >= target) return count;
        const node = await cdp.evaluate(`(() => { const g = window.__emberwild.game; const alive = g.world.nodes.filter(n => n.kind === '${kind}' && n.alive); if (!alive.length) return null; alive.sort((a, b) => Math.hypot(a.x - g.player.x, a.y - g.player.y) - Math.hypot(b.x - g.player.x, b.y - g.player.y)); return { x: alive[0].x, y: alive[0].y }; })()`);
        if (!node) return count;
        await walkTo(cdp, node.x, node.y);
        await swingAt(cdp, node.x, node.y, swingsPerNode);
      }
      return cdp.evaluate(`(() => { const g = window.__emberwild.game; return g.inv.slots.reduce((a, s) => a + (s && s.id === '${itemId}' ? s.count : 0), 0); })()`);
    }
    const invCount = (id) => cdp.evaluate(`(() => { const g = window.__emberwild.game; return g.inv.slots.reduce((a, s) => a + (s && s.id === '${id}' ? s.count : 0), 0); })()`);

    // Walk to the nearest tree and chop it (real keys + real clicks).
    const wood1 = await gather('tree', 'wood', 10, 4);
    check('chopping trees yields wood (10+)', wood1 >= 10, `wood=${wood1}`);
    await cdp.screenshot(`${ROOT}tools/play-chop.jpg`, 85);

    // Walk to a berry bush and pick it.
    const berries = await gather('bush', 'berry', 3, 2);
    check('picking a bush yields berries', berries >= 3, `berries=${berries}`);

    // HOOK: lower hunger so eating is observable, then eat a berry with key 1.
    await cdp.evaluate(`window.__emberwild.game.player.hunger = 60`);
    await cdp.tapKey('Digit1', '1', 49);
    await sleep(300);
    const hunger = await cdp.evaluate(`window.__emberwild.game.player.hunger`);
    // 60 + 18 = 78, minus a few tenths of passive drain before the read.
    check('eating a berry (key 1) restores hunger [HOOK set hunger=60]', hunger > 77 && hunger <= 78, `hunger=${hunger}`);

    // Mine rocks for stone.
    const stone = await gather('rock', 'stone', 6, 5);
    check('mining rocks yields stone (6+)', stone >= 6, `stone=${stone}`);

    // Round 2: walk north into the snowfield and gather its resources.
    const frostwood = await gather('frostpine', 'frostwood', 4, 4);
    check('chopping a frost pine yields frostwood (4+)', frostwood >= 4, `frostwood=${frostwood}`);
    const seenSnow = await cdp.evaluate(`window.__emberwild.game.seenBiomes.snow === true`);
    check('walking into the snowfield announces the biome', seenSnow === true);
    const ice = await gather('icerock', 'ice', 2, 5);
    check('mining an ice rock yields ice (2+)', ice >= 2, `ice=${ice}`);

    // Craft an axe: open panel with C, click the axe row.
    await cdp.tapKey('KeyC', 'c', 67);
    await sleep(300);
    const panelOpen = await cdp.evaluate(`window.__emberwild.game.craftOpen`);
    check('C opens the crafting panel', panelOpen === true);
    await cdp.click(1104, 150); // axe row (row 0)
    await sleep(300);
    const axe = await cdp.evaluate(`(() => { const g = window.__emberwild.game; return { axe: g.inv.slots.reduce((a, s) => a + (s && s.id === 'axe' ? s.count : 0), 0), hasAxe: g.hasAxe }; })()`);
    check('crafted the Wooden Axe by clicking its recipe', axe.axe === 1 && axe.hasAxe === true, JSON.stringify(axe));
    await cdp.screenshot(`${ROOT}tools/play-craft.jpg`, 85);

    // Round 2: craft a frost salve (row 9) and use it with key 5.
    await cdp.click(1104, 618); // frost salve row (row 9)
    await sleep(300);
    const salve = await invCount('frostSalve');
    check('crafted a Frost Salve from ice + berry', salve === 1, `frostSalve=${salve}`);
    await cdp.evaluate(`window.__emberwild.game.player.hp = 50`);
    await cdp.tapKey('Digit5', '5', 53);
    await sleep(300);
    const hpAfterSalve = await cdp.evaluate(`window.__emberwild.game.player.hp`);
    check('frost salve (key 5) heals 40 HP [HOOK set hp=50]', hpAfterSalve >= 89 && hpAfterSalve <= 92, `hp=${hpAfterSalve}`);

    // Craft a campfire: the panel stays open after the axe craft, so click
    // the campfire row (row 3) directly — no C tap (that would CLOSE it).
    const stillOpen = await cdp.evaluate(`window.__emberwild.game.craftOpen`);
    check('crafting panel stays open after crafting the axe', stillOpen === true);
    await cdp.click(1104, 308); // campfire row (row 3)
    await sleep(300);
    const placing = await cdp.evaluate(`window.__emberwild.game.placing`);
    check('campfire craft enters placement mode', placing === 'campfire', `placing=${placing}`);
    await cdp.click(720, 360); // place near the player
    await sleep(300);
    const placed = await cdp.evaluate(`(() => { const g = window.__emberwild.game; return { n: g.buildings.length, kind: g.buildings[0]?.kind }; })()`);
    check('campfire placed in the world', placed.n === 1 && placed.kind === 'campfire', JSON.stringify(placed));

    // Round 2: craft a frostwood wall (row 8) and place it 100 px right of the player.
    await cdp.tapKey('KeyC', 'c', 67);
    await sleep(300);
    await cdp.click(1104, 566); // frostwood wall row (row 8)
    await sleep(300);
    const placingWall = await cdp.evaluate(`window.__emberwild.game.placing`);
    check('frostwood wall craft enters placement mode', placingWall === 'frostwall', `placing=${placingWall}`);
    const wallSpot = await cdp.evaluate(`(() => { const g = window.__emberwild.game; return { x: g.player.x + 100, y: g.player.y }; })()`);
    const wallScreen = await screenPosOf(cdp, wallSpot.x, wallSpot.y);
    await cdp.click(wallScreen.x, wallScreen.y);
    await sleep(300);
    const wallPlaced = await cdp.evaluate(`(() => { const g = window.__emberwild.game; return g.buildings.map((b) => ({ kind: b.kind, hp: b.hp })); })()`);
    check('frostwood wall placed with 100 HP', wallPlaced.some((b) => b.kind === 'frostwall' && b.hp === 100), JSON.stringify(wallPlaced));

    // HOOK: jump the clock to dusk, then let the night arrive naturally.
    await cdp.evaluate(`window.__emberwild.game.cycleT = 0.61 * 150`);
    await sleep(2500);
    const duskEnemies = await cdp.evaluate(`window.__emberwild.game.enemies.length`);
    check('dusk spawns the wolf pack [HOOK clock jump to dusk]', duskEnemies >= 3, `enemies=${duskEnemies}`);
    await cdp.evaluate(`window.__emberwild.game.cycleT = 0.74 * 150`);
    await sleep(2000);
    const phase = await cdp.evaluate(`window.__emberwild.game.phase`);
    check('night phase arrives', phase === 'night', `phase=${phase}`);
    await cdp.screenshot(`${ROOT}tools/play-night.jpg`, 85);

    // Fight: step AWAY from the campfire first — wolves will not come within
    // reach while the fire holds them off (that is the point of the fire).
    // Then wait for a wolf to close in and click it until it dies.
    const away = await cdp.evaluate(`(() => { const g = window.__emberwild.game; const fire = g.buildings.find(b => b.kind === 'campfire'); if (!fire) return { x: g.player.x, y: g.player.y - 260 }; const a = Math.atan2(g.player.y - fire.y, g.player.x - fire.x); return { x: g.player.x + Math.cos(a) * 260, y: g.player.y + Math.sin(a) * 260 }; })()`);
    await walkTo(cdp, away.x, away.y);
    // Swing only inside the 86px reach, and eat a berry if hurt.
    let slain = 0;
    const fightT0 = Date.now();
    while (Date.now() - fightT0 < 40000) {
      const w = await cdp.evaluate(`(() => { const g = window.__emberwild.game; const alive = g.enemies.filter(w => !w.dead); if (!alive.length) return null; alive.sort((a, b) => Math.hypot(a.x - g.player.x, a.y - g.player.y) - Math.hypot(b.x - g.player.x, b.y - g.player.y)); const w0 = alive[0]; return { x: w0.x, y: w0.y, d: Math.hypot(w0.x - g.player.x, w0.y - g.player.y), slain: g.stats.foesSlain, hp: g.player.hp }; })()`);
      if (!w) break;
      slain = w.slain;
      if (slain >= 1) break;
      if (w.hp < 50) {
        await cdp.tapKey('Digit1', '1', 49);
        await sleep(200);
      }
      if (w.d < 80) {
        await swingAt(cdp, w.x, w.y, 1);
      } else if (Date.now() - fightT0 > 10000 && w.d > 200) {
        // The wolf is holding off — walk toward it to force the fight.
        await walkTo(cdp, w.x, w.y, 3000);
      }
      await sleep(250);
    }
    check('killed a wolf with axe swings at night', slain >= 1, `foesSlain=${slain}`);
    const meat = await cdp.evaluate(`(() => { const g = window.__emberwild.game; return g.inv.slots.reduce((a, s) => a + (s && s.id === 'meat' ? s.count : 0), 0); })()`);
    check('dead wolf drops raw meat', meat >= 2, `meat=${meat}`);
    await cdp.screenshot(`${ROOT}tools/play-fight.jpg`, 85);

    // Round 2: new enemy kinds, spawned through the debug hook (the night-1
    // pack is wolves-only by design, so the new kinds are exercised directly).
    // A pup at close range: one axe swing kills it (20 HP), drops 1 meat.
    await cdp.evaluate(`window.__emberwild.game.player.hp = 100`);
    await cdp.evaluate(`window.__emberwild.spawn('pup', 70, 0)`);
    let pupSlain = false;
    const pupT0 = Date.now();
    while (Date.now() - pupT0 < 15000) {
      const s = await cdp.evaluate(`(() => { const g = window.__emberwild.game; const alive = g.enemies.filter((e) => !e.dead && e.kind === 'pup'); const near = alive.length ? alive[0] : null; return { slain: g.stats.foesSlain, pup: near ? { x: near.x, y: near.y, d: Math.hypot(near.x - g.player.x, near.y - g.player.y) } : null }; })()`);
      if (s.slain >= 2) { pupSlain = true; break; }
      if (s.pup && s.pup.d < 80) await swingAt(cdp, s.pup.x, s.pup.y, 1);
      await sleep(250);
    }
    check('a gloompup can be killed with axe swings [HOOK spawned]', pupSlain === true);
    const meatAfterPup = await cdp.evaluate(`(() => { const g = window.__emberwild.game; return g.inv.slots.reduce((a, s) => a + (s && s.id === 'meat' ? s.count : 0), 0); })()`);
    check('dead pup drops 1 raw meat (wolf 2 + pup 1 = 3)', meatAfterPup >= 3, `meat=${meatAfterPup}`);

    // A spitter 220 px away (inside its 150–280 spit band, away from the
    // fire): it lobs a glob within its 2.6 s cooldown.
    await cdp.evaluate(`window.__emberwild.game.player.hp = 100`);
    const sp = await cdp.evaluate(`(() => { const g = window.__emberwild.game; const fire = g.buildings.find((b) => b.kind === 'campfire'); const a = fire ? Math.atan2(g.player.y - fire.y, g.player.x - fire.x) : 0; return { dx: Math.cos(a) * 220, dy: Math.sin(a) * 220 }; })()`);
    await cdp.evaluate(`window.__emberwild.spawn('spitter', ${sp.dx}, ${sp.dy})`);
    let spits = 0;
    const spitT0 = Date.now();
    while (Date.now() - spitT0 < 12000) {
      spits = await cdp.evaluate(`window.__emberwild.game.stats.spits`);
      if (spits >= 1) break;
      await sleep(500);
    }
    check('a spitter lobs a glob at range [HOOK spawned]', spits >= 1, `spits=${spits}`);

    // The alpha: 120 HP, slow, bites for 20.
    await cdp.evaluate(`window.__emberwild.spawn('alpha', 300, 0)`);
    await sleep(500);
    const alpha = await cdp.evaluate(`(() => { const g = window.__emberwild.game; const a = g.enemies.find((e) => e.kind === 'alpha' && !e.dead); return a ? { hp: a.hp, bite: a.cfg.bite, state: a.state } : null; })()`);
    check('the gloom alpha spawns with 120 HP and a 20-damage bite [HOOK spawned]', alpha !== null && alpha.hp === 120 && alpha.bite === 20, JSON.stringify(alpha));

    // HOOK: win path — last night, seconds before dawn. Clear the wolves and
    // restore HP first so the DAWN TRANSITION is what is tested (combat and
    // death are already proven above); if the fight killed the player,
    // restart first.
    let alive = await cdp.evaluate(`window.__emberwild.game.state`);
    if (alive === 'dead') {
      await cdp.tapKey('KeyR', 'r', 82);
      await sleep(500);
    }
    await cdp.evaluate(`(() => { const g = window.__emberwild.game; g.enemies = []; g.player.hp = 100; g.dayNumber = 3; g.cycleT = 150 - 0.5; })()`);
    await sleep(1500);
    st = await cdp.evaluate(`window.__emberwild.game.state`);
    check('surviving to dawn of day 4 wins [HOOK clock jump]', st === 'won', `state=${st}`);
    await cdp.screenshot(`${ROOT}tools/play-won.jpg`, 85);

    // Restart with R, then HOOK: starve to death.
    await cdp.tapKey('KeyR', 'r', 82);
    await sleep(500);
    st = await cdp.evaluate(`window.__emberwild.game.state`);
    check('R restarts after winning', st === 'playing', `state=${st}`);
    await cdp.evaluate(`(() => { const g = window.__emberwild.game; g.player.hp = 1; g.player.hunger = 0; })()`);
    await sleep(5000);
    st = await cdp.evaluate(`window.__emberwild.game.state`);
    check('starvation kills the player [HOOK hp=1 hunger=0]', st === 'dead', `state=${st}`);

    check('no console errors during play', cdp.consoleErrors.length === 0, cdp.consoleErrors.join(' | '));
    const external = cdp.requests.filter((u) => !u.startsWith('http://127.0.0.1:8931'));
    check('no network requests outside game/', external.length === 0, external.join(', '));
    console.log(`\nrequests seen: ${cdp.requests.length} (all local: ${external.length === 0})`);
  } finally {
    await cdp.close();
    server.kill('SIGKILL');
  }
  console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error('PLAYTEST CRASH:', e);
  process.exit(2);
});
