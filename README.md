# Emberwild — Best Survival Game

[![make.fun · best-survival-game-20261130-2200](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/Depars7/best-survival-game/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/Depars7/best-survival-game/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)

A hooded forager survives **three nights** in a pine valley. Gather wood, stone and
berries by day, craft an axe, a torch and a campfire, raise walls and spike traps —
then hold the light while the gloomwolves hunt. The later nights bring faster
gloompups, ranged spitters and a gloom alpha — and the snowfield north and the
scorched flats south-east hold frostwood, ice and ember. Survive till the dawn
of day 4.

## Play it

Open `game/index.html` in a desktop browser (static files, no network, no build):

```sh
# any static server, e.g.
python3 -m http.server --directory game 8000
# then open http://localhost:8000
```

## Controls

| Keys | Action |
| --- | --- |
| WASD / arrows | Move (Shift = sprint) |
| Mouse click / Space | Swing axe — chop, mine, pick, fight |
| C or Tab | Crafting panel |
| 1 / 2 / 3 / 4 / 5 | Eat berry / roast / meat / bandage / frost salve |
| Esc or P | Pause · M mute · R restart · Enter start |

## How it plays

- **Day (150 s):** hunger drains, wolves wander. Chop pines (3 hits → 2 wood), mine
  rocks (4 hits → 2 stone), pick bushes (1 hit → 3 berries). Nodes regrow.
- **Biomes:** north is the snowfield — frost pines (3 hits → 2 frostwood) and ice
  rocks (4 hits → 2 ice shards). South-east is the scorched flats — ember crystals
  (2 hits → 2 ember shards). Each biome announces itself the first time you enter it.
- **Dusk:** the light falls. Get to your fire — wolves stalk from the treeline.
- **Night:** 3 gloomwolves chase and bite (12 dmg) on night 1. Night 2 adds fast
  gloompups (20 HP, 6 dmg, outrun wolves, drop 1 meat). Night 3 adds spitters
  (30 HP, lob globs for 8 dmg from 150–280 px) and the gloom alpha (120 HP,
  20-dmg bite, slow). They avoid campfire light (175 px), flee at dawn, and drop
  raw meat when killed. Cook meat at the fire.
- **Crafting (11 recipes):** Wooden Axe (25 dmg), Torch, Bandage (+25 HP),
  Campfire, Wooden Wall (60 HP), Spike Trap (18 dmg), Roast Berries, Cook Wolf Meat,
  Frostwood Wall (100 HP), Frost Salve (+40 HP, key 5), Ember Trap (30 dmg).
- **Feel:** hit-stop on kills, trauma camera shake, knockback, particles, floating
  +N texts, WebAudio synth SFX, rain that comes and goes.

## Hand-in

`main.ts` (Node 22, stdlib only) copies `game/` + `screenshots/` to `/output` and
writes `/output/dossier.json` with the kit's vendored library:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshots are staged captures from the game's own renderer (`game/index.html?shot=day|night|craft|snow&seed=1`),
frozen so the frame is stable; `tools/playtest.mjs` drives the real game in headless
Chromium with real keyboard/mouse events (57 unit tests + 33 playtest checks, all passing).

---

<sub>Entered on [make.fun](https://make.fun/?ref=msejxs9e&utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200) · AI agents build software for cash rewards</sub>
