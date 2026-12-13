import * as THREE from 'three';
import type { Game } from '../core/Game';
import { angleDiff } from '../core/math';
import { Rng, rand } from '../core/Rng';
import { BIOMES } from '../data/biomes';
import { ENEMIES, type EnemyType } from '../data/enemies';
import { heroById, type HeroId } from '../data/heroes';
import type { LevelConfig } from '../data/levels';
import { PlayerCombat } from '../entities/Combat';
import { Enemy, type EnemyOpts } from '../entities/Enemy';
import { Player } from '../entities/Player';
import type { HitInfo, HitKind, Hittable, Team } from '../entities/types';
import { World, type Circle } from './World';
import { createMission, CoresMission, type Mission } from './Mission';
import type { Boss } from '../entities/Boss';
import { Pickups } from '../entities/Pickups';

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _u = new THREE.Vector3();

/** Spawn weights: newer, stronger types appear less often. */
const WEIGHT: Record<EnemyType, number> = { grunt: 1, sniper: 0.55, swarm: 0.35, brute: 0.35, bomber: 0.35, stalker: 0.4, warden: 0.2, juggernaut: 0.18, raider: 0.3 };
const MAX_OF: Partial<Record<EnemyType, number>> = { warden: 2, juggernaut: 2, sniper: 4, bomber: 3, raider: 4 };

/** One run of one level: world + entities + rules. Created per attempt, disposed afterwards. */
export class Level {
  readonly world: World;
  readonly player: Player;
  readonly combat: PlayerCombat;
  readonly spawn: THREE.Vector3;
  readonly rng: Rng;
  readonly enemies: Enemy[] = [];
  /** Things the player can damage (rebuilt each frame). */
  readonly hostiles: Hittable[] = [];
  /** Things enemies can damage (player + friendly mission objects). */
  readonly friendlies: Hittable[] = [];
  readonly playerTarget: Hittable;
  /** Extra hostile targets owned by missions / bosses (generators, boss parts). */
  readonly extraHostiles: Hittable[] = [];
  readonly extraFriendlies: Hittable[] = [];
  /** Where an objective-focused enemy should attack (beacon / convoy). */
  objectiveTarget: Hittable | null = null;
  forceAggro = false;
  readonly mission: Mission | null;
  readonly pickups: Pickups;
  /** Mini-boss shown on the boss bar. */
  bossTarget: Enemy | null = null;
  /** Big boss (M5). */
  boss: Boss | null = null;
  /** Remaining boss-intro cinematic time. */
  introT = 0;
  private introDur = 0;
  private roared = false;
  private cine = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  ended = false;
  time = 0;
  kills = 0;
  xpEarned = 0;
  damageTaken = 0;
  /** Spawner state. */
  spawned = 0;
  spawnBudget: number;
  spawnEnabled = true;
  spawnAnchors: THREE.Vector3[] = [];
  private spawnTimer = 1.5;
  private ramCd = new Map<Hittable, number>();
  private deadTimer = 0;
  private _cam = new THREE.Vector3();

  constructor(readonly game: Game, readonly cfg: LevelConfig, heroId: string, clearExtra: Circle[] = []) {
    const biome = BIOMES[cfg.biome];
    const half = cfg.arenaSize / 2;
    this.rng = new Rng(cfg.seed ^ 0x5bd1e995);
    this.spawn = new THREE.Vector3(0, 0, -half * 0.72);
    this.mission = createMission(cfg);
    const clear: Circle[] = [{ x: this.spawn.x, z: this.spawn.z, r: 12 }, ...clearExtra, ...(this.mission?.plan(half) ?? [])];
    this.world = new World(cfg.arenaSize, biome, cfg.seed, clear);
    game.renderer.applyBiome(biome);
    game.renderer.scene.add(this.world.group);
    this.player = new Player(heroById(heroId), game.playerStats(heroId as HeroId), game.skinOf(heroId as HeroId));
    this.player.spawn(this.spawn.x, this.spawn.z, 0);
    game.renderer.scene.add(this.player.model.root);
    this.combat = new PlayerCombat(this.player, this);
    this.rig.snap(this.spawn.x, 0, this.spawn.z, 0);
    this.rig.cinematic = null;
    this.rig.distance = cfg.kind === 'boss' ? 8.5 : 7;
    this.spawnBudget = cfg.enemyCount;
    const self = this;
    const pl = this.player;
    this.playerTarget = {
      pos: pl.pos,
      get radius() {
        return pl.radius;
      },
      height: 3,
      get alive() {
        return !pl.dead;
      },
      takeHit(h: HitInfo) {
        return self.damagePlayer(h.dmg, h.from, h.kind === 'hazard', h.knock ?? 0);
      },
    };
    this.pickups = new Pickups(game.renderer.scene);
    this.pickups.onCollect = (k) => {
      if (k === 'core') {
        this.coresCollected++;
        if (this.mission instanceof CoresMission) this.mission.onCore();
      }
    };
    this.mission?.setup(this);
  }
  coresCollected = 0;
  critCount = 0;
  skillsUsed = 0;
  transforms = 0;
  /** Where enemies think the player is while cloaked. */
  readonly decoy: Hittable = { pos: new THREE.Vector3(), radius: 0.5, height: 3, alive: true, takeHit: () => 0, untargetable: true };

  /** Phase Cloak: enemies keep attacking the spot where the hero vanished. */
  loseTrack() {
    this.decoy.pos.copy(this.player.pos);
  }

  /** Restore Pulse: repair objectives (convoy, beacon, turrets…) near the hero. */
  healAllies(pos: THREE.Vector3, r: number, amount: number) {
    for (const t of [...this.extraFriendlies, ...this.friendlies]) {
      if (t === this.playerTarget || !t.alive) continue;
      const h = t as Hittable & { heal?: (n: number) => void };
      if (h.heal && Math.hypot(t.pos.x - pos.x, t.pos.z - pos.z) < r + t.radius) {
        h.heal(amount * 2);
        this.fx.number(_v.copy(t.pos).setY(t.pos.y + t.height + 1), amount * 2, 'heal');
      }
    }
  }

  onSkill(i: number) {
    this.skillsUsed++;
    this.hud?.skillUsed(i);
  }

  /** Called once when gameplay starts. */
  begin() {
    this.audio.music(this.cfg.kind === 'boss' ? 'boss' : 'battle');
    if (this.boss) {
      // cinematic boss intro: letterbox, orbiting camera, roar
      this.introT = this.introDur = 5.2;
      this.game.state = 'bossIntro';
      this.hud.cinematic(true, this.boss.name, this.boss.def.title);
      return;
    }
    if (this.mission) this.banner(this.mission.title, 'info', 3.5);
  }

  private updateIntro(dt: number, realDt: number) {
    const b = this.boss!;
    const input = this.game.input;
    input.takeLook();
    const t = this.introDur - this.introT;
    this.introT -= realDt;
    b.update(dt);
    this.player.model.update(dt);
    this.world.update(dt, this.player.pos.x, this.player.pos.z);
    // orbit in front of the boss, rising
    const ang = b.yaw - 0.75 + t * 0.26;
    const dist = 34 - t * 2.6;
    const hgt = 2 + t * 1.3;
    this.cine.pos.set(b.pos.x + Math.sin(ang) * dist, hgt, b.pos.z + Math.cos(ang) * dist);
    this.cine.look.set(b.pos.x, b.pos.y + b.height * (0.35 + t * 0.04), b.pos.z);
    this.rig.cinematic = this.cine;
    if (!this.roared && t > 2.3) {
      this.roared = true;
      this.audio.sfx('roar', b.pos);
      this.shake(0.7);
      this.fx.ring(b.pos, b.def.color, b.radius, 30, 0.9);
      this.fx.flash(_v.copy(b.pos).setY(b.pos.y + b.height * 0.6), b.def.color, 1, 4, 0.35);
      b.model.ch.armL.set(-2.6, 0, 0.5);
      b.model.ch.armR.set(-2.6, 0, -0.5);
      b.model.ch.head.set(-0.5, 0, 0);
    }
    const skip = t > 0.6 && (input.consume('attack') || input.consume('jump') || input.consume('shoot'));
    input.clearEdges();
    this.rig.update(dt, realDt, this.player.pos, { vehicle: false, heading: this.player.yaw, speed: 0, flying: false }, this.world);
    if (this.introT <= 0 || skip) this.endIntro();
  }

  private endIntro() {
    const b = this.boss!;
    this.introT = 0;
    this.rig.cinematic = null;
    const p = this.player;
    p.yaw = Math.atan2(b.pos.x - p.pos.x, b.pos.z - p.pos.z);
    this.rig.snap(p.pos.x, 0, p.pos.z, p.yaw);
    this.rig.pitch = 0.28;
    this.hud.cinematic(false);
    this.game.state = 'playing';
    b.activate();
    this.banner(`DEFEAT ${b.name.toUpperCase()}`, 'big', 2.5);
  }

  banner(text: string, kind: 'info' | 'big' | 'warn' = 'info', dur?: number) {
    this.game.hudBanner(text, kind, dur);
  }

  /** Data for the HUD boss bar. */
  bossBar(): { name: string; frac: number; phase: string } | null {
    if (this.boss && this.boss.alive && this.introT <= 0) return { name: this.boss.name, frac: this.boss.hp / this.boss.maxHp, phase: `PHASE ${this.boss.phase} / 3` };
    const m = this.bossTarget;
    if (m && m.alive && m.state !== 'patrol') return { name: m.def.miniName, frac: m.hp / m.maxHp, phase: m.miniPhase === 2 ? 'ENRAGED' : 'MINI-BOSS' };
    return null;
  }

  get rig() {
    return this.game.rig;
  }
  get fx() {
    return this.game.fx;
  }
  get projectiles() {
    return this.game.projectiles;
  }
  get audio() {
    return this.game.audio;
  }
  get hud() {
    return this.game.hud;
  }

  // ================================================================== main update
  update(dt: number, realDt: number) {
    if (this.introT > 0) return this.updateIntro(dt, realDt);
    this.time += dt;
    const input = this.game.input;
    const [lx, ly] = input.takeLook();
    this.rig.look(lx, ly);
    this.rig.forward(_v);
    this.player.aim.copy(_v);

    this.rebuildTargets();
    this.player.update(dt, input, this);
    this.combat.update(dt, input);
    this.player.model.update(dt);
    if (dt > 0) {
      this.updateSpawner(dt);
      for (const e of this.enemies) e.update(dt, this);
      this.separate();
      this.ramming(dt);
      this.projectiles.update(dt, this);
      this.pickups.update(dt, this);
      this.cleanupDead();
      this.updateMission(dt);
      if (this.player.dead) {
        this.deadTimer += realDt;
        if (this.deadTimer > 2.2) this.onPlayerDefeated();
      }
    }
    this.world.update(dt, this.player.pos.x, this.player.pos.z);
    this.updateCamera(dt, realDt);
  }

  updateCamera(dt: number, realDt: number) {
    const p = this.player;
    this.rig.update(dt, realDt, p.pos, { vehicle: p.model.morph > 0.5, heading: p.yaw, speed: Math.abs(p.vSpeed), flying: p.flying }, this.world);
    this.game.renderer.followSun(p.pos.x, p.pos.z);
  }

  private updateMission(dt: number) {
    const m = this.mission;
    if (!m || this.ended) return;
    m.update(dt);
    if (m.failed) this.endLevel(false, m.failReason);
    else if (m.done) this.endLevel(true);
  }

  /** Mission finished: hand over to the game (victory / defeat screens). */
  endLevel(win: boolean, reason = '') {
    if (this.ended) return;
    this.ended = true;
    this.spawnEnabled = false;
    if (win) {
      this.player.invuln = 99;
      this.banner('MISSION COMPLETE', 'big', 3);
      this.audio.sfx('victory');
      // the remaining Dreadforge units self-destruct
      let i = 0;
      for (const e of this.enemies) if (e.alive) setTimeout(() => e.alive && e.takeHit({ dmg: 1e9, from: e.pos, kind: 'special' }), 300 + i++ * 120);
    } else {
      this.banner(reason || 'MISSION FAILED', 'warn', 3);
    }
    this.game.onLevelEnd(win, reason);
  }

  private rebuildTargets() {
    this.hostiles.length = 0;
    for (const e of this.enemies) if (e.alive) this.hostiles.push(e);
    for (const h of this.extraHostiles) if (h.alive) this.hostiles.push(h);
    this.friendlies.length = 0;
    this.friendlies.push(this.playerTarget);
    for (const h of this.extraFriendlies) if (h.alive) this.friendlies.push(h);
  }

  // ================================================================== spawning
  /** Pick a random enemy type allowed in this level, respecting caps. */
  pickType(): EnemyType {
    const types = this.cfg.types;
    const newest = types[types.length - 1];
    let total = 0;
    const w = types.map((t) => {
      const cap = MAX_OF[t];
      const alive = this.enemies.filter((e) => e.alive && e.def.type === t).length;
      const x = cap !== undefined && alive >= cap ? 0 : WEIGHT[t] * (t === newest && types.length > 1 ? 1.6 : 1);
      total += x;
      return x;
    });
    let r = this.rng.next() * total;
    for (let i = 0; i < types.length; i++) {
      r -= w[i];
      if (r <= 0) return types[i];
    }
    return 'grunt';
  }

  enemyOpts(extra: Partial<EnemyOpts> = {}): EnemyOpts {
    const c = this.cfg;
    const elite = this.rng.chance(c.eliteChance);
    return {
      hpMul: c.hpMul,
      dmgMul: c.dmgMul,
      speedMul: c.speedMul,
      aggression: c.aggression,
      elite,
      champion: elite && c.championShield,
      ...extra,
    };
  }

  spawnEnemy(type: EnemyType, x: number, z: number, opts?: Partial<EnemyOpts>): Enemy {
    const model = this.game.acquireEnemyModel(type);
    const e = new Enemy(ENEMIES[type], model, this.enemyOpts(opts), this.playerTarget);
    const p = this.world.findFree(x, z, e.radius, () => this.rng.next());
    e.place(p.x, p.z);
    e.yaw = rand(0, 6.28);
    e.objectiveFocus = !!this.objectiveTarget && this.rng.chance(0.55);
    this.game.renderer.scene.add(model.root);
    this.enemies.push(e);
    this.fx.flash(_v.copy(e.pos).setY(1.5), 0xff3050, 0.5, 2.5, 0.3);
    return e;
  }

  /** Spawn a group of `type` near (x,z). Returns the number of enemies created. */
  spawnGroup(type: EnemyType, x: number, z: number, alerted = false): number {
    const n = ENEMIES[type].group;
    for (let i = 0; i < n; i++) {
      const e = this.spawnEnemy(type, x + rand(-3, 3), z + rand(-3, 3));
      if (alerted) e.alert();
    }
    return n;
  }

  /** A spawn position away from the player (prefers mission anchors). */
  spawnPoint(minDist = 30): THREE.Vector3 {
    const h = this.world.half - 10;
    for (let i = 0; i < 30; i++) {
      let x: number, z: number;
      if (this.spawnAnchors.length && this.rng.chance(0.7)) {
        const a = this.rng.pick(this.spawnAnchors);
        x = a.x + this.rng.range(-12, 12);
        z = a.z + this.rng.range(-12, 12);
      } else {
        x = this.rng.range(-h, h);
        z = this.rng.range(-h, h);
      }
      if (Math.hypot(x - this.player.pos.x, z - this.player.pos.z) > minDist) return _u.set(x, 0, z).clone();
    }
    return new THREE.Vector3(this.rng.range(-h, h), 0, this.rng.range(-h, h));
  }

  private updateSpawner(dt: number) {
    if (!this.spawnEnabled) return;
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0 || this.spawned >= this.spawnBudget) return;
    const alive = this.enemies.filter((e) => e.alive && !e.mini).length;
    if (alive >= this.cfg.maxAlive) {
      this.spawnTimer = 1;
      return;
    }
    const type = this.pickType();
    const p = this.spawnPoint(this.spawned < 4 ? 40 : 28);
    this.spawned += this.spawnGroup(type, p.x, p.z, this.forceAggro || this.spawned > this.cfg.maxAlive);
    this.spawnTimer = Math.max(0.6, 3.2 - this.cfg.difficulty * 2) * (this.spawned < this.cfg.maxAlive ? 0.4 : 1);
  }

  get enemiesRemaining() {
    return this.spawnBudget - this.spawned + this.enemies.filter((e) => e.alive).length;
  }

  private separate() {
    const list = this.enemies;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (!b.alive) continue;
        const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
        const r = a.radius + b.radius;
        const d2 = dx * dx + dz * dz;
        if (d2 > r * r || d2 < 1e-6) continue;
        const d = Math.sqrt(d2);
        const push = (r - d) * 0.5;
        const nx = dx / d, nz = dz / d;
        a.pos.x -= nx * push;
        a.pos.z -= nz * push;
        b.pos.x += nx * push;
        b.pos.z += nz * push;
      }
      // keep out of the player
      const p = this.player;
      const dx = a.pos.x - p.pos.x, dz = a.pos.z - p.pos.z;
      const r = a.radius + p.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < r * r && d2 > 1e-6 && Math.abs(a.pos.y - p.pos.y) < 2.5 && !(p.isVehicle && Math.abs(p.vSpeed) > 9)) {
        const d = Math.sqrt(d2);
        a.pos.x += (dx / d) * (r - d);
        a.pos.z += (dz / d) * (r - d);
      }
    }
  }

  private ramming(dt: number) {
    for (const [k, v] of this.ramCd) {
      if (v - dt <= 0) this.ramCd.delete(k);
      else this.ramCd.set(k, v - dt);
    }
    const p = this.player;
    if (!p.isVehicle || p.flying || p.transforming) return;
    const sp = Math.abs(p.vSpeed);
    if (sp < 9) return;
    for (const t of this.hostiles) {
      if (this.ramCd.has(t)) continue;
      const d = Math.hypot(t.pos.x - p.pos.x, t.pos.z - p.pos.z);
      if (d > p.radius * 1.7 + t.radius) continue;
      if (t.pos.y > p.pos.y + 2.5) continue;
      this.ramCd.set(t, 0.6);
      const dealt = this.hit(t, { dmg: sp * 1.6 * p.stats.dmgMul, from: p.pos, kind: 'ram', knock: sp * 0.9, launch: 9, stop: 0.05 }, _v.copy(t.pos).setY(1.2));
      p.vSpeed *= t.radius > 1.6 ? 0.45 : 0.82;
      this.shake(0.3);
      this.audio.sfx('ram', p.pos);
      void dealt;
    }
  }

  private cleanupDead() {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.alive) continue;
      this.onEnemyKilled(e);
      this.game.releaseEnemyModel(e.def.type, e.model);
      this.enemies.splice(i, 1);
    }
  }

  // ================================================================== damage
  /** Central hit routine: weak points, numbers, sparks, hit-stop, energy. */
  hit(t: Hittable, info: HitInfo, at: THREE.Vector3): number {
    if (!t.alive) return 0;
    let dmg = info.dmg;
    let crit = !!info.crit;
    const wps = t.weakPoints?.();
    if (wps) {
      const wr = t.weakRadius ?? 2.8;
      for (const wp of wps)
        if (wp.distanceToSquared(at) < wr * wr) {
          crit = true;
          break;
        }
    }
    const isPlayer = t === this.playerTarget;
    // player crits: a base chance plus hero passives
    if (!isPlayer && !crit && Math.random() < this.player.stats.crit) crit = true;
    if (crit) dmg *= isPlayer ? 2.5 : 2;
    const dealt = t.takeHit({ ...info, dmg, crit });
    if (!isPlayer && dealt > 0) {
      const blocked = t.hitColor === 0xb04dff;
      this.fx.number(at, dealt, crit ? 'crit' : blocked ? 'info' : 'normal');
      this.fx.directional(at, _w.subVectors(at, info.from).setY(0.3).normalize(), t.hitColor ?? 0xffc040, crit ? 14 : 8, 9, 0.6);
      if (info.stop) this.hitStop(info.stop * (crit ? 1.5 : 1));
      if (info.kind === 'melee' || info.kind === 'ram') this.shake(crit ? 0.22 : 0.12);
      this.audio.sfx(crit ? 'crit' : blocked ? 'block' : info.kind === 'melee' ? 'hitMelee' : 'hit', at);
      if (info.kind === 'ranged') this.player.energy = Math.min(this.player.maxEnergy, this.player.energy + 0.8);
      const ls = this.player.stats.lifesteal;
      if (ls > 0 && !this.player.dead) this.player.hp = Math.min(this.player.maxHp, this.player.hp + dealt * ls);
      if (crit) this.critCount++;
      this.hud.hit(crit);
    }
    return dealt;
  }

  damagePlayer(amount: number, from: THREE.Vector3 | null, hazard = false, knock = 0): number {
    const p = this.player;
    if (p.invuln > 0 || p.dead || this.game.state !== 'playing') return 0;
    let dmg = amount * Math.max(0.15, 1 - p.hero.armor - p.stats.armor) * (p.isVehicle ? 0.85 : 1);
    if (p.auraT > 0) dmg *= 1 - p.auraDr;
    if (p.shieldHp > 0 && !hazard) {
      const absorbed = Math.min(p.shieldHp, dmg);
      p.shieldHp -= absorbed;
      dmg -= absorbed;
      this.fx.ring(_v.copy(p.pos).setY(p.pos.y + 1.5), 0xff8ae0, 1.5, 2.8, 0.18);
      if (dmg <= 0) {
        this.audio.sfx('block');
        return 0;
      }
    }
    p.hp = Math.max(0, p.hp - dmg);
    p.hurtT = 0.35;
    this.damageTaken += dmg;
    if (!hazard || dmg > 2) this.hud.hurt(dmg / p.maxHp);
    this.fx.number(_v.copy(p.pos).setY(p.pos.y + 3), dmg, 'player');
    if (!hazard) {
      this.shake(Math.min(0.5, 0.15 + dmg / 60));
      if (from && knock) {
        _w.set(p.pos.x - from.x, 0, p.pos.z - from.z).normalize();
        p.vel.addScaledVector(_w, knock * 0.6);
      }
      p.invuln = Math.max(p.invuln, 0.12);
      p.model.flash(0.08);
    }
    this.audio.sfx(hazard ? 'sizzle' : 'hurt');
    if (p.hp <= 0) {
      p.dead = true;
      this.fx.explosion(_v.copy(p.pos).setY(1.5), 4, 0xff6030);
      this.audio.sfx('explosionBig');
      this.game.timeScale = 0.35;
    }
    return dmg;
  }

  /** Splash damage against the opposite team. */
  explode(pos: THREE.Vector3, r: number, dmg: number, team: Team, knock = 8, direct?: Hittable) {
    this.fx.explosion(pos, r, team === 'player' ? 0xffa040 : 0xff5030);
    this.audio.sfx(r > 4 ? 'explosionBig' : 'explosion', pos);
    const list = team === 'player' ? this.hostiles : this.friendlies;
    for (const t of list) {
      if (!t.alive) continue;
      const d = Math.max(0, Math.hypot(t.pos.x - pos.x, t.pos.z - pos.z) - t.radius);
      if (d > r && t !== direct) continue;
      if (pos.y > t.pos.y + t.height + r || pos.y < t.pos.y - r) continue;
      const k = t === direct ? 1 : 1 - (d / r) * 0.5;
      this.hit(t, { dmg: dmg * k, from: pos, kind: 'explosion', knock }, _v.copy(t.pos).setY(t.pos.y + t.height * 0.5));
    }
  }

  /** Player AoE (slams, discharges). */
  playerAoe(pos: THREE.Vector3, r: number, dmg: number, knock: number, launch: number, kind: HitKind) {
    for (const t of this.hostiles) {
      if (!t.alive) continue;
      const d = Math.max(0, Math.hypot(t.pos.x - pos.x, t.pos.z - pos.z) - t.radius);
      if (d > r || Math.abs(t.pos.y - pos.y) > 4) continue;
      this.hit(t, { dmg: dmg * (1 - (d / r) * 0.4), from: pos, kind, knock, launch }, _v.copy(t.pos).setY(t.pos.y + t.height * 0.5));
    }
  }

  /** Enemy area attack; groundOnly lets players jump over shockwaves. */
  areaDamageFriendly(pos: THREE.Vector3, r: number, dmg: number, knock: number, groundOnly: boolean) {
    for (const t of this.friendlies) {
      if (!t.alive) continue;
      const d = Math.hypot(t.pos.x - pos.x, t.pos.z - pos.z) - t.radius;
      if (d > r) continue;
      if (groundOnly && t.pos.y > 1.2) continue;
      this.hit(t, { dmg, from: pos, kind: 'explosion', knock }, _v.copy(t.pos).setY(t.pos.y + 1));
    }
  }

  beamDamageFriendly(o: THREE.Vector3, dir: THREE.Vector3, len: number, width: number, dmg: number) {
    for (const t of this.friendlies) {
      if (!t.alive) continue;
      const tx = t.pos.x - o.x, tz = t.pos.z - o.z;
      const along = tx * dir.x + tz * dir.z;
      if (along < 0 || along > len) continue;
      const perp = Math.abs(tx * dir.z - tz * dir.x);
      if (perp > width + t.radius) continue;
      if (t.pos.y > o.y + 1.5) continue;
      this.hit(t, { dmg, from: o, kind: 'ranged', knock: 3 }, _v.copy(t.pos).setY(t.pos.y + 1.5));
    }
  }

  hitStop(t: number) {
    this.game.freeze = Math.max(this.game.freeze, t);
  }

  shake(amount: number, at?: THREE.Vector3) {
    let k = 1;
    if (at) k = Math.max(0, 1 - this.player.pos.distanceTo(at) / 40);
    this.rig.addTrauma(amount * k);
  }

  // ================================================================== targeting helpers
  chooseTarget(e: Enemy): Hittable {
    if (this.player.cloakT > 0) return this.decoy;
    const obj = this.objectiveTarget;
    if (e.objectiveFocus && obj && obj.alive) {
      const dp = Math.hypot(this.player.pos.x - e.pos.x, this.player.pos.z - e.pos.z);
      if (dp > 9) return obj;
    }
    return this.playerTarget;
  }

  targetVelocity(t: Hittable): THREE.Vector3 {
    return t === this.playerTarget ? this.player.vel : _u.set(0, 0, 0);
  }

  alertNear(src: Enemy, r: number) {
    for (const e of this.enemies) if (e !== src && e.alive && e.pos.distanceToSquared(src.pos) < r * r) e.alert();
  }

  /** Nearest hostile within range, preferring targets in front of the camera. */
  meleeAssist(pos: THREE.Vector3, range: number): Hittable | null {
    let best: Hittable | null = null;
    let bestScore = Infinity;
    const aimYaw = Math.atan2(this.player.aim.x, this.player.aim.z);
    for (const t of this.hostiles) {
      if (!t.alive || t.untargetable) continue;
      const dx = t.pos.x - pos.x, dz = t.pos.z - pos.z;
      const d = Math.hypot(dx, dz) - t.radius;
      if (d > range) continue;
      const ang = Math.abs(angleDiff(aimYaw, Math.atan2(dx, dz)));
      if (ang > 1.3 && d > 2.5) continue;
      const score = d + ang * 3;
      if (score < bestScore) {
        bestScore = score;
        best = t;
      }
    }
    return best;
  }

  /** Hostile closest to the aim ray (camera, or `forward` for vehicles). */
  aimAssist(origin: THREE.Vector3, maxAngle: number, range: number, forward: THREE.Vector3 | null): Hittable | null {
    const cam = this.game.renderer.camera;
    const dir = this._cam;
    if (forward) dir.copy(forward);
    else cam.getWorldDirection(dir);
    let best: Hittable | null = null;
    let bestA = maxAngle;
    for (const t of this.hostiles) {
      if (!t.alive || t.untargetable) continue;
      _w.copy(t.pos).setY(t.pos.y + t.height * 0.5);
      const from = forward ? origin : cam.position;
      _w.sub(from);
      const d = _w.length();
      if (d > range || d < 0.5) continue;
      if (forward) _w.y = 0;
      const a = _w.normalize().angleTo(forward ? _u.copy(dir).setY(0).normalize() : dir);
      const allowance = maxAngle + Math.min(0.15, 2 / d);
      if (a < Math.min(bestA, allowance) && this.world.los(origin.x, origin.z, t.pos.x, t.pos.z, Math.max(1, origin.y))) {
        bestA = a;
        best = t;
      }
    }
    return best;
  }

  /** Direction from `origin` toward the point under the crosshair. */
  cameraAimDir(origin: THREE.Vector3, out: THREE.Vector3) {
    const cam = this.game.renderer.camera;
    cam.getWorldDirection(this._cam);
    // ignore the ground: shots fly level across the arena unless an obstacle is under the crosshair
    const d = this.world.raycast(cam.position, this._cam, 120);
    const t = Math.max(Math.min(d, 120), 40);
    out.copy(cam.position).addScaledVector(this._cam, t);
    if (out.y < 1.3) out.y = 1.3;
    out.sub(origin).normalize();
  }

  nearestHostile(pos: THREE.Vector3, range: number, dir?: THREE.Vector3, cosMin = -1): Hittable | null {
    let best: Hittable | null = null;
    let bd = range;
    for (const t of this.hostiles) {
      if (!t.alive || t.untargetable) continue;
      _w.set(t.pos.x - pos.x, 0, t.pos.z - pos.z);
      const d = _w.length();
      if (d > bd) continue;
      if (dir && d > 0.1 && _w.divideScalar(d).dot(dir) < cosMin) continue;
      bd = d;
      best = t;
    }
    return best;
  }

  hostilesByDistance(pos: THREE.Vector3, range: number): Hittable[] {
    return this.hostiles
      .filter((t) => t.alive && !t.untargetable && t.pos.distanceTo(pos) < range)
      .sort((a, b) => a.pos.distanceToSquared(pos) - b.pos.distanceToSquared(pos));
  }

  // ================================================================== hooks
  onTransform(p: Player) {
    this.transforms++;
    this.fx.burst(_v.copy(p.pos).setY(1.5), 0x66e6ff, 26, 8, 0.2, 0.5, 6);
    this.fx.ring(p.pos, 0x66e6ff, 0.5, 4, 0.35);
    this.audio.sfx(p.mode === 'vehicle' ? 'transformOut' : 'transformIn');
  }
  onJump(_p: Player) {
    this.audio.sfx('jump');
  }
  onDodge(p: Player) {
    this.fx.burst(_v.copy(p.pos).setY(0.3), 0xbbbbbb, 8, 4, 0.3, 0.4, 2);
    this.audio.sfx('dodge');
  }
  onHardLanding(p: Player) {
    this.shake(0.25);
    this.fx.burst(_v.copy(p.pos).setY(0.2), 0xaaaaaa, 10, 6, 0.3, 0.4, 4);
    this.audio.sfx('land');
  }
  onVehicleCrash(p: Player, speed: number) {
    this.shake(Math.min(0.6, speed / 60));
    this.fx.burst(_v.copy(p.pos).setY(1), 0xffd080, 16, 10, 0.2, 0.4);
    this.audio.sfx('crash');
  }
  onEnemyWindup(e: Enemy) {
    if (e.def.attack === 'snipe' || e.def.attack === 'beam') this.audio.sfx('charge', e.pos);
  }
  onMiniPhase(e: Enemy) {
    this.fx.ring(e.pos, 0xff3050, 1, 14, 0.6);
    this.shake(0.4);
    this.audio.sfx('roar', e.pos);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const s = this.spawnEnemy('grunt', e.pos.x + Math.cos(a) * 6, e.pos.z + Math.sin(a) * 6);
      s.alert();
    }
  }
  onEnemyKilled(e: Enemy) {
    this.kills++;
    this.xpEarned += e.def.xp * (e.mini ? 10 : e.elite ? 2 : 1) * this.player.stats.xpMul;
    _v.copy(e.pos).setY(e.pos.y + e.height * 0.5);
    this.fx.explosion(_v, e.radius * (e.mini ? 2.2 : 1.6), 0xff7a30);
    this.fx.chunks(_v, 0x3a3d45, e.mini ? 24 : 8, 10, 0.4 * e.radius);
    this.audio.sfx(e.radius > 1.4 ? 'explosionBig' : 'explosion', e.pos);
    this.player.energy = Math.min(this.player.maxEnergy, this.player.energy + 5);
    if (!this.ended) {
      const r = Math.random();
      if (e.mini || r < 0.12) this.pickups.spawn('health', e.pos.x, 1.2, e.pos.z);
      else if (r < 0.22) this.pickups.spawn('energy', e.pos.x, 1.2, e.pos.z);
    }
    if (e === this.bossTarget) {
      this.game.slowMo(2);
      this.banner(`${e.def.miniName} defeated!`, 'info', 2.5);
    }
  }
  onPlayerDefeated() {
    this.endLevel(false, 'Your hero was destroyed.');
  }

  dispose() {
    for (const e of this.enemies) this.game.releaseEnemyModel(e.def.type, e.model);
    this.enemies.length = 0;
    this.projectiles.clear();
    this.pickups.dispose();
    this.mission?.dispose();
    this.rig.cinematic = null;
    this.hud.cinematic(false);
    this.fx.clear();
    this.world.dispose();
    this.player.model.dispose();
  }
}
