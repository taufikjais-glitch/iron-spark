# IRON SPARK: Rise of the Vanguard — Technical Plan

A browser 3D action game about robots that transform into vehicles. All characters, names, models,
sounds and music are original and generated in code. Stack: **Three.js + TypeScript + Vite**.
No external assets of any kind (no textures, models, fonts or audio files).

---

## 1. Architecture

```
            ┌─────────────┐   state changes    ┌──────────────┐
  main.ts → │    Game     │ ─────────────────→ │   Menus (UI) │  DOM overlay
            │ (state FSM) │ ←───────────────── │  Hud/Minimap │
            └─────┬───────┘   user actions     └──────────────┘
                  │ fixed-step update (60 Hz) + render each frame
     ┌────────────┼──────────────┬───────────────┬───────────────┐
     ▼            ▼              ▼               ▼               ▼
  Input      Level (one run)   Renderer        Effects          Audio
 (kb/mouse/  ├ World (map,    (WebGL, shadows, (instanced       (Web Audio synth
  touch)     │  colliders,     bloom composer,  particles,       sfx + sequenced
             │  instanced      camera rig,      damage numbers,  music)
             │  props)         screen shake)    flashes, lights)
             ├ Player (hero, RobotModel w/ transform)
             ├ Enemies[] (EnemyAI FSM) / Boss (phases, patterns)
             ├ Projectiles (pooled) / Pickups
             └ Mission (objective logic → HUD + minimap markers)
```

* **Game** owns the global state machine, the render loop, the save file and the current `Level`.
* **Level** is created fresh for each run from a `LevelConfig` (pure data produced by the level
  formula) and disposed afterwards. Everything inside a level is simulated by a fixed time-step
  (1/60 s) accumulator, scaled by a global `timeScale` used for hit-stop and slow-motion.
* **Data-driven content**: heroes, enemies, bosses, biomes, missions and upgrades are plain
  objects in `src/data/*`. Adding content = adding an entry (see README).
* **Models** are built from primitive geometries (box / cylinder / cone), merged per segment into
  one vertex-coloured mesh + one glowing mesh, so a whole robot is ~10–14 draw calls.
  Every segment stores a *robot pose* and a *vehicle pose*; transforming lerps between them in
  0.6 s with per-segment stagger and easing.

### Performance rules (60 fps target on a mid-range laptop)
* Static props → one `InstancedMesh` per prop kind per level.
* Particles → one `InstancedMesh` (additive, glowing) + one (lit debris), fixed-size ring buffers.
* Projectiles, damage numbers, explosion flashes, point lights, enemy models → object pools.
* Fixed number of point lights (so shaders never recompile mid-fight).
* Collisions: static AABBs in a uniform spatial hash; entities use circle tests.
* Adaptive quality: if the frame time stays high, pixel ratio and bloom resolution drop.

---

## 2. Folders

```
games/iron-spark/
├─ index.html            canvas + UI root
├─ PLAN.md / README.md
├─ src/
│  ├─ main.ts            bootstrap
│  ├─ core/              Game (FSM + loop), Input, Rng, Pool, Save, math helpers
│  ├─ render/            Renderer (composer/bloom/shadows), CameraRig, Effects, models
│  ├─ entities/          Player, Enemy (+AI), Boss, Projectiles, Pickups
│  ├─ world/             World (seeded map gen), Mission, Level (one run)
│  ├─ data/              heroes, enemies, bosses, biomes, levels (formula), base, meta
│  ├─ ui/                Hud, Minimap, Menus, TouchControls, styles.css
│  └─ audio/             Audio (sfx synth + music sequencer)
```

---

## 3. Game states

```
BOOT → TITLE ──→ SELECT (hero) ──→ MAP (1–100 grid) ──→ BRIEFING ──→ PLAYING ⇄ PAUSED
          ▲          ▲   │             │   ▲                │   ▲
          │          │   └─→ MAP       └→ SHOP ┘            │   └─ BOSS_INTRO (cinematic)
          │          │                                      ├─→ VICTORY → MAP / next level
          └──────────┴──────────────────────────────────────┴─→ DEFEAT  → retry / MAP
```

| State | Purpose |
|---|---|
| TITLE | Logo, Play, Settings (volume, quality, sensitivity), credits. |
| SELECT | Rotating 3D hero preview (auto-transforms), stat bars, locked heroes greyed. |
| MAP | 100-level grid with locks and 0–3 stars, chapter/biome headers, shop button. |
| SHOP | Spend XP + Spark Cores on HP / damage / speed / energy / combo moves. |
| PLAYING | The level. HUD + minimap + objective. |
| BOSS_INTRO | Letterboxed camera fly-around with boss name card; input locked. |
| PAUSED | Resume / restart / settings / quit. |
| VICTORY / DEFEAT | Stats, stars, rewards, next / retry. |

---

## 4. Level-config formula (all 100 levels)

Every level is generated from its number `n` (1–100). Nothing is hand-authored except the boss table.

```
c          = ceil(n / 10)                       chapter 1..10
d          = (n - 1) / 99                       difficulty 0..1
seed       = mulberry32-hash(n * 7919 + 1337)
kind       = n % 10 == 0 ? BOSS : n % 5 == 0 ? MINIBOSS : NORMAL
biome      = kind == BOSS ? bosses[c].biome
           : BIOMES[(n - 1 + floor((n - 1) / 10)) % 5]     (city, desert, ice, volcanic, space)
mission    = BOSS     → "defeat boss"
             MINIBOSS → "defeat mini-boss" (+ its escort)
             NORMAL   → MISSIONS[(idx + c - 1) % 6]   idx = index of the level among the chapter's
                                                       8 normal levels (0..7), so every chapter has all 6:
                                                       generators, rescue, extraction, defend 90 s,
                                                       10 Spark Cores, escort
enemyCount = min(48, round(6 + 0.30 n + 1.2 c))           total enemies spawned over the level
maxAlive   = min(22, 5 + floor(n / 6))                    simultaneous cap (waves refill)
hpMul      = 1 + 0.045 (n - 1)                            L100 ≈ ×5.5
dmgMul     = 1 + 0.030 (n - 1)                            L100 ≈ ×4.0
aggression = 0.35 + 0.60 d                                attack rate, flank chance, retreat threshold
speedMul   = 1 + 0.25 d
arenaSize  = 150 + 8 c                                    square side (world units)
types      = ENEMY_UNLOCKS up to chapter c                (see table)
eliteChance= c >= 7 ? 0.10 + 0.05 (c - 7) : 0
generators = 3 + floor(c / 3)      allies = 3 + floor(c / 4)      cores = 10
defendTime = 90 s                  escortLength = 90 + 6 c        extractionDist = 0.8 * arenaSize
parTime    = 150 + 4 c  (s)        bossHp = boss.baseHp * (1 + 0.35 (c - 1))
rewards    : xp = 80 + 20 n (+50 % boss, +25 % mini-boss), cores = 3 + floor(n / 4)
stars      : 1 = cleared, +1 = finished above 50 % HP, +1 = under par time
```

### Enemy unlocks (a new type every 10 levels)

| Chapter | Levels | New type | Behaviour |
|---|---|---|---|
| 1 | 1–10 | **Grunt** (melee drone) + light **Sniper** from level 3 | patrol/chase/lunge, flank in pairs |
| 2 | 11–20 | **Drone Swarm** | flocks of 5, dive and pepper bolts |
| 3 | 21–30 | **Brute** (front shield) | shield blocks 80 % from the front; slam |
| 4 | 31–40 | **Bomber** | lobs mortars at telegraphed spots, keeps range |
| 5 | 41–50 | **Stalker** | fast, cloaks while approaching, backstabs |
| 6 | 51–60 | **Warden** | projects damage shields on nearby allies |
| 7 | 61–70 | **Elite variants** | gold trim, +60 % HP, +30 % speed, faster attacks |
| 8 | 71–80 | **Juggernaut** | slow, heavy, sweeping beam |
| 9 | 81–90 | **Dread Champions** | elites that also spawn with a Warden shield |
| 10 | 91–100 | **Full army** | every type, max aggression, Warlord Vexor at 100 |

### Bosses (every 10th level, 3 phases each, weak points, cinematic intro)

| Lvl | Boss | Biome | Signature patterns |
|---|---|---|---|
| 10 | Scrapjaw the Crusher | City ruins | slam shockwaves → charge → summon + slams |
| 20 | Dune Reaver | Desert canyon | fan volleys → laser sweep → mortar rain |
| 30 | Cryo Colossus | Ice base | ice-spike rings → homing frost orbs → spiral storm |
| 40 | Magmaw | Volcanic forge | mortar rain → slam + fan → eruption spirals |
| 50 | Orbital Overseer | Space station | spiral → twin sweep → summon swarms |
| 60 | Hydra Bastion | City ruins | three-head fans, heads are weak points |
| 70 | Sandstorm Titan | Desert canyon | charges + homing → rain + spikes |
| 80 | Frostbite Wyrm | Ice base | sweep + spikes → spirals + homing |
| 90 | Inferno Forgemaster | Volcanic forge | slam + mortars → summons + spiral fans |
| 100 | **Warlord Vexor** | Space station | tank shelling + ramming → robot blade dashes → both + summons |

Phases change at 66 % and 33 % HP (short invulnerable roar, faster patterns, new attacks).
Weak points (glowing cores) take ×2.5 damage. Mini-bosses (levels 5, 15, …, 95) are giant
versions of the current chapter's newest enemy with 2 phases and a health bar.

---

## 5. Milestones

### v1 (done)
M1 scaffold and movement → M2 combat and AI → M3 missions and HUD → M4 the 100-level formula and saves →
M5 bosses → M6 menus → M7 audio, touch and performance.

### v2 upgrade (2.0.0, done)

Each milestone was built, type-checked and tested in a headless browser at 937×360, 981×438 (a 2576×1150 phone at DPR 2.6) and 390×800 portrait.

| # | Content |
|---|---|
| M1 | Bevelled, layered robots (chamfered plates, panel seams, glowing visors). 8 heroes with tiers, roles, vehicle forms, 2 passives + 2 actives, skins and ranks. Nine Dreadforge units, ten bosses (Warlord Vexor redesigned), Vanguard Star and Forge Fang SVG emblems |
| M2 | Hero showcase: rotating hero on a glowing hex platform over a starfield, swipe/arrows, tier ribbon, stat bars, hex ability icons with tooltips, Upgrade/Skins, lock overlay, fixed Deploy button |
| M3 | Split key-art title screen with circuit-chip start and hex buttons. Hex HUD: portrait, HP/energy, tracker, minimap, boss bar, combo counter, hit flash, six touch actions, movable controls |
| M4 | Forge Base hub: isometric base, 7 buildings with real-time upgrades and speed-up, walls and turrets, base-defence waves every 15 levels |
| M5 | Timed rescue, hack terminals, boss hunt and base defence. Daily missions, achievements, 1–3 stars and a path-style campaign map |
| M6 | Bloom, shadows, hit-stop, boss-kill slow-mo, particles, combat-intensity music layers, Low/Med/High quality with an automatic fallback, instancing and pooling |
