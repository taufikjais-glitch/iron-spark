# IRON SPARK: Rise of the Vanguard

A browser 3D action game: you play robots that transform into vehicles and fight the Dreadforge army
across 100 levels. Built with **Three.js + TypeScript + Vite**. Every model is made from primitives
(boxes, cylinders, cones) in code, and every sound and all music are synthesized with the Web Audio API.
There are no asset files. All characters, names and designs are original.

## Run it

Requires Node.js 20+.

```bash
cd games/iron-spark
npm install
npm run dev        # http://localhost:5173 (also on your LAN, so you can open it on a phone)
npm run build      # type-check + production build → dist/
npm run preview    # serve the build → http://localhost:4173/iron-spark/
```

Production builds use the GitHub Pages base path `/iron-spark/`, and `npm run preview` serves at
http://localhost:4173/iron-spark/. To host somewhere else, build with `BASE_PATH=/ npm run build`
(or any other path, ending in `/`).

## Install on Android (PWA) and GitHub Pages

The game is an installable Progressive Web App:
* `public/manifest.webmanifest`: name "IRON SPARK", fullscreen, landscape, theme colour `#55e6ff`.
* `public/icons/`: 192 px and 512 px icons plus a maskable icon, all drawn in code by `scripts/make-icons.mjs`.
  If you change the design, run `npm run icons` and commit the PNGs.
* Service worker: at build time `vite.config.ts` writes `dist/sw.js`, which lists every built file. On the
  first visit the whole game is cached, so afterwards it starts and plays offline. Each deploy gets a new
  cache, and the old one is deleted. The worker is registered only in production builds.

**Deploy:** `.github/workflows/deploy.yml` builds the game and publishes it to GitHub Pages on every
push to `main`, or manually from **Actions → Deploy IRON SPARK to GitHub Pages → Run workflow**.
One-time setup: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

**Install on the phone:** open https://taufikjais-glitch.github.io/iron-spark/ in Chrome on Android, then use **⋮ → Add to Home screen / Install app**.
It launches fullscreen in landscape and works without a connection after the first load.

### Dev shortcuts
| URL | Effect |
|---|---|
| `?level=37&dev` | Skip the menus and start level 37 directly (unlocks it) |
| `?level=10&dev&hero=granite` | Same, with a given hero (`bastion`, `dash`, `talon`, `granite`, `ember`, `wraith`, `colossus`, `nova`) |
| `?level=15&dev&defense` | Start a Forge Base defence wave |
| `?dev&gallery=heroes` | Model line-up (`heroes`, `enemies` or `bosses`) |
| `?touch=1` / `?touch=0` | Force the touch controls on or off |

`window.game` is exposed in the console. For example, `game.level.player.invuln = 1e9` makes you invincible and `game.level.endLevel(true)` wins the level.

## Controls

| Action | Keyboard / mouse | Touch (hex buttons, movable in Settings → Move controls) |
|---|---|---|
| Move | WASD / arrows | Left thumb: the joystick appears where you touch. Push fully to run |
| Look / aim | Mouse (click the game to lock the pointer) | Drag on the right half |
| Jump | Space | ⤒ |
| Dodge-roll (brief invulnerability) | C | ↻ |
| Attack (melee combo) | Left mouse / J | ⚔ (big button) |
| Shoot | Right mouse / K | ✦ |
| Skill 1 / Skill 2 (energy + cooldown) | Q / L and E / R / U | hero skill icons (cooldown sweep on the hex) |
| Transform robot ⇄ vehicle | F | ⇄ |
| Vehicle | W/S throttle, A/D steer, Shift boost. Ram enemies at speed | Joystick steers |
| Jet / hover heroes | Space climb, C dive | ⤒ / ↻ |
| Pause | Esc / P | II |

## Game overview

* **Title screen** → **Forge Base** (hub) → Battle / Heroes / Build / Missions / Settings.
* **8 heroes**, each with a tier, a role, a vehicle form, 2 passives and 2 active skills. Unlock by level or buy early with Spark Cores:

  | Hero | Tier | Role | Vehicle | Unlocks at |
  |---|---|---|---|---|
  | Bastion | Legendary | Leader · Defender | Cab-over hauler | Level 1 |
  | Dash | Common | Scout · Assassin | Low coupe | 5 |
  | Talon | Epic | Aerial Striker | Stealth jet (flies) | 10 |
  | Granite | Rare | Siege · Artillery | Tracked siege tank | 20 |
  | Ember | Rare | Support · Fire | Crash-tender truck | 35 |
  | Wraith | Epic | Sniper · Infiltrator | Motorbike | 50 |
  | Colossus | Legendary | Brawler · Tank | Tracked mining rig | 70 |
  | Nova | Legendary | Support · Energy | Hover-craft | 90 |

  Heroes rank up with XP and cores (the Workshop sets the rank cap) and have 3 colour skins each.
* **Dreadforge army:** Grunt, Sniper, Drone Swarm, Brute, Siege Walker, Shadow Stalker, Cryo Warden, Jet Raider, Magma Titan.
* **Missions:** destroy generators, timed rescue, reach extraction, defend the beacon, hack terminals, escort the convoy, boss hunt,
  collect Spark Cores, plus a **base-defence wave every 15 levels** (protect the Forge Core with your walls and turrets).
* **Every 5th level** is a mini-boss. **Every 10th level** is a boss with three phases, telegraphed patterns, glowing weak points (×2.5),
  a cinematic intro and a slow-motion kill. The final boss, **Warlord Vexor**, is a silver-and-crimson siege tyrant with a tank form.
* **Forge Base:** 7 buildings (Workshop, Armory, Power Core, Med Bay, Radar, Training Hall, Defence Turrets) upgraded with
  Spark Cores and Alloy. Upgrades take real time and can be finished early with cores.
* **Meta:** 1–3 stars per level, a path-style campaign map with boss nodes, 3 daily missions (reset 00:00 UTC) and 16 achievements.
* **Emblems:** the Vanguard Star (heroes) and the Forge Fang (Dreadforge) are original SVGs in `src/render/heroModels.ts`.
* **Saving:** everything is saved in `localStorage` (key `ironspark.save.v1`, schema v2; v1 saves are migrated).
  Settings → Account/Save exports and imports a save code. Every read and write is wrapped in try/catch.

## Project layout

```
src/
  main.ts                 entry: creates Game
  core/                   Game (state machine + loop), Input, Save, Rng, Pool, math
  render/                 Renderer (shadows, bloom, quality), CameraRig, ModelKit (bevelled primitive robots + transform),
                          heroModels / enemyModels / bossModels / propModels, Effects (instanced particles),
                          Showroom (hero platform + title key art), BaseScene (isometric Forge Base)
  entities/               Player, Combat (player attacks), Enemy (AI FSM), Boss, Projectiles (one instanced mesh), Pickups
  world/                  World (seeded arena + colliders), Level (one attempt: spawning, damage, hooks), Mission (all objectives)
  data/                   heroes, enemies, bosses, levels (the 1–100 formula), biomes, base (buildings), meta (dailies, achievements)
  ui/                     Hud, Minimap, Menus, TouchControls, styles.css
  audio/Audio.ts          synthesized SFX + sequenced music
```

[PLAN.md](PLAN.md) has the architecture, the game-state diagram and the full level formula.

## How to…

### …tune or add levels
Levels are not hand-made. `levelConfig(n)` in `src/data/levels.ts` turns a level number into everything
the level needs: seed, biome, mission, enemy count/caps, HP/damage multipliers, aggression, arena size,
enemy types, rewards and par time.
* **Change difficulty:** edit the formulas in `levelConfig` (for example `hpMul`, `dmgMul`, `enemyCount`, `maxAlive`).
* **More levels:** raise `MAX_LEVEL`. Chapters (`ceil(n/10)`), bosses and biomes keep cycling. Give new chapters entries in `BOSS_BIOMES` and `BOSSES`.
* **Hand-tune one level:** add an entry to `LEVEL_OVERRIDES` in the same file, e.g. `42: { mission: 'defend', enemyCount: 40 }`.
* **New mission type:** subclass `Mission` in `src/world/Mission.ts` (implement `plan`, `setup`, `update`,
  `progressText`, `progress`, `markers`), add its id to `MissionType`/`MISSION_ORDER` and a case in `createMission`.

### …add an enemy
1. Build a model in `src/render/enemyModels.ts` from `box/cyl/cone/sph` primitives. Each segment can join an animation channel (`legL`, `armR`, `head`…).
2. Add the id to `EnemyType` and an entry in `ENEMIES` (`src/data/enemies.ts`): HP, damage, speed, ranges, group size, XP, mini-boss name, and an `attack` kind.
   You can reuse an existing attack (`melee`, `snipe`, `bolts`, `slam`, `mortar`, `slash`, `support`, `beam`), or add a new `AttackKind` and handle it in
   `strikeTime` / `strikeStart` / `strikeUpdate` in `src/entities/Enemy.ts`.
3. Make it appear by adding it to `ENEMY_UNLOCKS` in `src/data/levels.ts` (chapter, optional `fromLevel`) and giving it a spawn weight in `WEIGHT` (and an optional cap in `MAX_OF`) in `src/world/Level.ts`.

Enemy models are pooled per type (`Game.acquireEnemyModel`), so spawning doesn't allocate after warm-up.

### …add a boss
1. Model: add a function to `src/render/bossModels.ts` (authored about 4–5 units tall, scaled in the def). Use glowing prims (`g > 0`) for the weak points.
2. Definition: add an entry to `BOSSES` in `src/data/bosses.ts`:
   * `scale`, `radius`, `height`, `baseHp`, `speed` (0 = stationary turret), optional `hover` for flying bosses
   * `weak`: weak-point positions in model space (match the glowing parts); `muzzles`: projectile origins
   * `phases`: three move pools from the attack library (`slam`, `stomp`, `shockwave`, `charge`, `fan`, `spiral`, `nova`, `mortar`, `meteor`, `laser`, `homing`, `spikes`, `summon`, `dive`)
   * `taunts` for the phase banners, `gait` for idle/walk animation, optional `transforms` + `vehicleMoves` for a two-form boss
3. Bosses are picked by chapter (`bossFor(n)`), so the 11th entry becomes the level-110 boss if you raise `MAX_LEVEL`.
4. New attack pattern: add a `MoveId` and a `case` in `Boss.runMove()` (`src/entities/Boss.ts`). Moves are short timelines.
   `this.after(t, fn)` schedules events (scaled by phase tempo), `this.tick` runs per-frame logic, and the return value is the move duration.
   Telegraph everything (`L.fx.telegraph`, aiming beams) so players can react.

### …add a hero
Add a model in `src/render/heroModels.ts` (each segment needs a `robot` and a `vehicle` pose; the 0.6 s transform blends between them) and an entry in `HEROES`
(`src/data/heroes.ts`) with tier, role, bio, stat bars, melee/ranged weapons, 2 `passives` (stat mods), 2 `actives` (skill kinds:
`charge`, `pulse`, `volley`, `cone`, `leap`, `heal`, `cloak`, `lance`, `aura`, `shield`), skins, `unlockLevel` and `coreCost`.

## Performance notes
* About 10–14 draw calls per robot: every segment's primitives are merged into one vertex-coloured mesh plus one glow mesh.
* World props, particles, debris and all projectiles are `InstancedMesh`es. Projectiles, flashes, rings, telegraphs, beams, damage numbers, lights and enemy models are pooled.
* Spatial-hash colliders, fixed 1/60 s sub-steps, adaptive pixel ratio, and Low/Medium/High quality settings (shadows, bloom, resolution).
* If a level runs below ~38 fps for 5 seconds, the game steps the quality down once and says so in a banner.
* A crowded level (22 enemies) measures about 430 draw calls and 46k triangles per frame, including the shadow and bloom passes.
