import * as THREE from 'three';
import { Rng, rand } from '../core/Rng';
import type { LevelConfig } from '../data/levels';
import { RobotModel } from '../render/ModelKit';
import { allyModel, beaconModel, cageModel, convoyModel, generatorModel, terminalModel, turretModel, wallModel } from '../render/propModels';
import { ENEMIES } from '../data/enemies';
import type { HitInfo, Hittable } from '../entities/types';
import type { Level } from './Level';
import type { Circle } from './World';
import { Boss } from '../entities/Boss';
import { bossFor } from '../data/bosses';

export interface Marker {
  x: number;
  z: number;
  color: string;
  label?: string;
  /** Show a 3D waypoint for this marker. */
  waypoint?: boolean;
}

const _v = new THREE.Vector3();

/**
 * A mission objective. Lifecycle:
 *   plan()  → pure: choose positions, return clear zones for the world generator
 *   setup() → create objects in the level
 *   update() each frame → sets done / failed
 */
export abstract class Mission {
  abstract readonly title: string;
  abstract readonly brief: string;
  done = false;
  failed = false;
  failReason = '';
  protected level!: Level;
  protected objects: RobotModel[] = [];
  constructor(protected cfg: LevelConfig, protected rng: Rng) {}

  abstract plan(half: number): Circle[];
  setup(level: Level) {
    this.level = level;
  }
  abstract update(dt: number): void;
  abstract progressText(): string;
  /** 0..1 for the objective bar. */
  abstract progress(): number;
  abstract markers(): Marker[];
  /** Optional warning line under the objective. */
  status(): string {
    return '';
  }

  protected addModel(def: () => import('../render/ModelKit').ModelDef, x: number, z: number, scale = 1): RobotModel {
    const m = new RobotModel(def(), scale);
    m.root.position.set(x, 0, z);
    this.level.game.renderer.scene.add(m.root);
    this.objects.push(m);
    return m;
  }

  /** Spread N points around the arena away from the player spawn. */
  protected spread(n: number, half: number, minFromSpawn = 40, minApart = 30): THREE.Vector3[] {
    const pts: THREE.Vector3[] = [];
    const spawnZ = -half * 0.72;
    const lim = half - 16;
    for (let tries = 0; pts.length < n && tries < 600; tries++) {
      const x = this.rng.range(-lim, lim), z = this.rng.range(-lim, lim);
      if (Math.hypot(x, z - spawnZ) < minFromSpawn) continue;
      if (pts.some((p) => Math.hypot(p.x - x, p.z - z) < (tries > 300 ? minApart * 0.6 : minApart))) continue;
      pts.push(new THREE.Vector3(x, 0, z));
    }
    return pts;
  }

  dispose() {
    for (const m of this.objects) m.dispose();
    this.objects.length = 0;
  }
}

// ==================================================================== destroy generators
class Generator implements Hittable {
  pos: THREE.Vector3;
  radius = 2.4;
  height = 6.5;
  alive = true;
  hp: number;
  maxHp: number;
  hitColor = 0xff8040;
  constructor(public model: RobotModel, private level: Level, hp: number) {
    this.pos = model.root.position;
    this.hp = this.maxHp = hp;
  }
  takeHit(h: HitInfo) {
    if (!this.alive) return 0;
    this.hp -= h.dmg;
    this.model.flash(0.06);
    if (this.hp <= 0) {
      this.alive = false;
      this.hp = 0;
      const L = this.level;
      _v.copy(this.pos).setY(4);
      L.fx.explosion(_v, 7, 0xff5030);
      L.fx.chunks(_v, 0x3a3d45, 20, 14, 0.7);
      L.shake(0.6, this.pos);
      L.hitStop(0.08);
      L.audio.sfx('explosionBig', this.pos);
      L.banner('Generator destroyed!');
      this.model.root.visible = false;
    }
    return h.dmg;
  }
}

export class GeneratorsMission extends Mission {
  title = 'Destroy the Dreadforge generators';
  brief = 'Shield generators power the enemy fortress. Smash every one of them.';
  private spots: THREE.Vector3[] = [];
  private gens: Generator[] = [];
  plan(half: number) {
    this.spots = this.spread(this.cfg.generators, half);
    return this.spots.map((p) => ({ x: p.x, z: p.z, r: 7 }));
  }
  override setup(level: Level) {
    super.setup(level);
    const hp = 260 * Math.sqrt(this.cfg.hpMul);
    for (const s of this.spots) {
      const g = new Generator(this.addModel(generatorModel, s.x, s.z), level, hp);
      this.gens.push(g);
      level.extraHostiles.push(g);
      level.spawnGroup(level.pickType(), s.x + rand(-8, 8), s.z + rand(-8, 8));
    }
    level.spawned += this.spots.length;
    level.spawnAnchors = this.spots;
  }
  update(dt: number) {
    for (const g of this.gens) if (g.alive) g.model.ch.head.y += dt * 2;
    for (const g of this.gens) g.model.update(dt);
    if (this.gens.every((g) => !g.alive)) this.done = true;
  }
  progressText() {
    return `${this.gens.filter((g) => !g.alive).length} / ${this.gens.length}`;
  }
  progress() {
    return this.gens.filter((g) => !g.alive).length / this.gens.length;
  }
  markers() {
    return this.gens.filter((g) => g.alive).map((g) => ({ x: g.pos.x, z: g.pos.z, color: '#ff4050', waypoint: true }));
  }
}

// ==================================================================== rescue allies
interface Captive {
  cage: RobotModel;
  ally: RobotModel;
  pos: THREE.Vector3;
  t: number;
  freed: boolean;
  beamT: number;
}
export class RescueMission extends Mission {
  title = 'Timed rescue';
  brief = 'The cages are rigged to self-destruct. Stand next to each one to break it open before the timer runs out.';
  private clock = 0;
  private spots: THREE.Vector3[] = [];
  private caps: Captive[] = [];
  private readonly need = 2.2;
  plan(half: number) {
    this.spots = this.spread(this.cfg.allies, half);
    return this.spots.map((p) => ({ x: p.x, z: p.z, r: 6 }));
  }
  override setup(level: Level) {
    super.setup(level);
    for (const s of this.spots) {
      const cage = this.addModel(cageModel, s.x, s.z);
      const ally = this.addModel(allyModel, s.x, s.z);
      ally.ch.armL.set(-2.6, 0, 0.3);
      ally.ch.armR.set(-2.6, 0, -0.3);
      this.caps.push({ cage, ally, pos: s, t: 0, freed: false, beamT: 0 });
      level.spawnGroup(level.pickType(), s.x + rand(-9, 9), s.z + rand(-9, 9));
    }
    level.spawned += this.spots.length;
    level.spawnAnchors = this.spots;
  }
  update(dt: number) {
    const L = this.level;
    const p = L.player;
    for (const c of this.caps) {
      if (c.freed) {
        if (c.beamT > 0) {
          c.beamT -= dt;
          c.ally.root.position.y += dt * 10;
          c.ally.root.scale.setScalar(Math.max(0.01, c.beamT));
          if (c.beamT <= 0) c.ally.root.visible = false;
        }
        c.cage.update(dt);
        continue;
      }
      const d = Math.hypot(p.pos.x - c.pos.x, p.pos.z - c.pos.z);
      if (d < 4.5 && !p.dead) {
        c.t += dt;
        if (Math.random() < 0.5) L.fx.trail(_v.set(c.pos.x + rand(-1.8, 1.8), rand(0.3, 3.8), c.pos.z + rand(-1.8, 1.8)), 0x55e6ff, 0.25, 0.4);
        if (c.t >= this.need) {
          c.freed = true;
          c.beamT = 1;
          c.cage.root.visible = false;
          L.fx.ring(c.pos, 0x55e6ff, 0.5, 6, 0.5);
          L.fx.beam(_v.set(c.pos.x, 0, c.pos.z), new THREE.Vector3(c.pos.x, 40, c.pos.z), 0x55e6ff, 1.6, 1);
          L.fx.burst(_v.set(c.pos.x, 1.5, c.pos.z), 0x55e6ff, 30, 8, 0.25, 0.6, 0);
          L.audio.sfx('rescue', c.pos);
          L.banner('Ally rescued!');
        }
      } else c.t = Math.max(0, c.t - dt * 0.5);
      // captive animation: bang on the bars
      c.ally.ch.armL.x = -2.4 + Math.sin(L.time * 6 + c.pos.x) * 0.3;
      c.ally.ch.armR.x = -2.4 + Math.cos(L.time * 6 + c.pos.x) * 0.3;
      c.ally.update(dt);
      c.cage.update(dt);
    }
    if (this.caps.every((c) => c.freed)) this.done = true;
    else {
      this.clock += dt;
      const left = this.cfg.rescueTime - this.clock;
      if (left <= 10 && Math.ceil(left) !== Math.ceil(left + dt) && left > 0) L.audio.sfx('ui');
      if (left <= 0) {
        this.failed = true;
        this.failReason = 'The cages self-destructed before every ally was freed.';
      }
    }
  }
  override status() {
    const c = this.caps.find((c) => !c.freed && c.t > 0);
    const left = Math.max(0, this.cfg.rescueTime - this.clock);
    const tm = `⏱ ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
    return c ? `${tm} · Breaking cage… ${Math.round((c.t / this.need) * 100)}%` : `${tm} until the cages blow`;
  }
  progressText() {
    return `${this.caps.filter((c) => c.freed).length} / ${this.caps.length}`;
  }
  progress() {
    return this.caps.filter((c) => c.freed).length / this.caps.length;
  }
  markers() {
    return this.caps.filter((c) => !c.freed).map((c) => ({ x: c.pos.x, z: c.pos.z, color: '#40ff90', waypoint: true }));
  }
}

// ==================================================================== reach the extraction point
export class ExtractMission extends Mission {
  title = 'Reach the extraction point';
  brief = 'Cross the battlefield to the extraction pad and hold it until the dropship locks on.';
  private target = new THREE.Vector3();
  private hold = 0;
  private readonly need = 3;
  private pillar?: THREE.Mesh;
  plan(half: number) {
    const a = this.rng.range(-0.6, 0.6);
    const r = half * 0.8;
    this.target.set(Math.sin(a) * r, 0, Math.cos(a) * r);
    return [{ x: this.target.x, z: this.target.z, r: 9 }];
  }
  override setup(level: Level) {
    super.setup(level);
    const g = new THREE.Group();
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(5, 5.4, 0.3, 24), new THREE.MeshStandardMaterial({ color: 0x3a4152, roughness: 0.6 }));
    pad.position.y = 0.15;
    pad.receiveShadow = true;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.15, 6, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x55e6ff).multiplyScalar(2), toneMapped: false }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.35;
    this.pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(4.4, 4.4, 60, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x55e6ff, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }),
    );
    this.pillar.position.y = 30;
    g.add(pad, ring, this.pillar);
    g.position.copy(this.target);
    level.game.renderer.scene.add(g);
    this.extra = g;
    // anchors along the route
    const sp = level.spawn;
    level.spawnAnchors = [0.35, 0.6, 0.85, 1].map((k) => new THREE.Vector3().lerpVectors(sp, this.target, k));
  }
  private extra?: THREE.Group;
  update(dt: number) {
    const L = this.level;
    const p = L.player;
    if (this.pillar) (this.pillar.material as THREE.MeshBasicMaterial).opacity = 0.1 + Math.sin(L.time * 3) * 0.04 + this.hold * 0.08;
    const d = Math.hypot(p.pos.x - this.target.x, p.pos.z - this.target.z);
    if (d < 5 && !p.dead) {
      this.hold += dt;
      if (this.hold >= this.need) this.done = true;
    } else this.hold = Math.max(0, this.hold - dt);
  }
  override status() {
    return this.hold > 0 ? `Dropship lock: ${Math.round((this.hold / this.need) * 100)}%` : '';
  }
  progressText() {
    const p = this.level.player;
    return `${Math.round(Math.hypot(p.pos.x - this.target.x, p.pos.z - this.target.z))} m`;
  }
  progress() {
    const p = this.level.player;
    const total = this.level.spawn.distanceTo(this.target);
    return Math.max(0, Math.min(1, 1 - Math.hypot(p.pos.x - this.target.x, p.pos.z - this.target.z) / total));
  }
  markers() {
    return [{ x: this.target.x, z: this.target.z, color: '#55e6ff', waypoint: true, label: 'EXTRACT' }];
  }
  override dispose() {
    super.dispose();
    this.extra?.removeFromParent();
  }
}

// ==================================================================== defend the beacon
class Structure implements Hittable {
  pos: THREE.Vector3;
  alive = true;
  hp: number;
  hitColor = 0x55e6ff;
  constructor(public model: RobotModel, public radius: number, public height: number, public maxHp: number, private onDestroyed: () => void) {
    this.pos = model.root.position;
    this.hp = maxHp;
  }
  takeHit(h: HitInfo) {
    if (!this.alive) return 0;
    const d = h.dmg * 0.6;
    this.hp -= d;
    this.model.flash(0.05);
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      this.onDestroyed();
    }
    return d;
  }
}

export class DefendMission extends Mission {
  title = 'Defend the Spark Beacon';
  brief = 'The beacon is calling reinforcements. Keep it standing for 90 seconds.';
  private at = new THREE.Vector3();
  private beacon!: Structure;
  private t = 0;
  plan(half: number) {
    this.at.set(this.rng.range(-10, 10), 0, -half * 0.35);
    return [{ x: this.at.x, z: this.at.z, r: 14 }];
  }
  override setup(level: Level) {
    super.setup(level);
    const m = this.addModel(beaconModel, this.at.x, this.at.z);
    this.beacon = new Structure(m, 3, 9, 700 + 40 * this.cfg.n, () => {
      this.failed = true;
      this.failReason = 'The beacon was destroyed.';
      level.fx.explosion(_v.copy(this.at).setY(4), 8, 0x55e6ff);
    });
    level.extraFriendlies.push(this.beacon);
    level.objectiveTarget = this.beacon;
    level.forceAggro = true;
    level.spawnBudget = 9999;
    const h = level.world.half - 14;
    level.spawnAnchors = [new THREE.Vector3(-h, 0, h), new THREE.Vector3(h, 0, h), new THREE.Vector3(0, 0, h), new THREE.Vector3(-h, 0, 0), new THREE.Vector3(h, 0, 0)];
  }
  update(dt: number) {
    this.t += dt;
    const m = this.beacon.model;
    m.ch.head.y += dt * 1.5;
    m.update(dt);
    if (this.t >= this.cfg.defendTime && this.beacon.alive) {
      this.done = true;
      this.level.spawnEnabled = false;
    }
  }
  override status() {
    return `Beacon integrity ${Math.ceil((this.beacon.hp / this.beacon.maxHp) * 100)}%`;
  }
  progressText() {
    const left = Math.max(0, this.cfg.defendTime - this.t);
    return `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
  }
  progress() {
    return Math.min(1, this.t / this.cfg.defendTime);
  }
  markers() {
    return [{ x: this.at.x, z: this.at.z, color: '#55e6ff', waypoint: true, label: 'BEACON' }];
  }
}

// ==================================================================== collect spark cores
export class CoresMission extends Mission {
  title = 'Collect 10 Spark Cores';
  brief = 'Raw Spark Cores are scattered across the zone. Grab them before the Dreadforge does.';
  private spots: THREE.Vector3[] = [];
  collected = 0;
  plan(half: number) {
    this.spots = this.spread(this.cfg.cores, half, 20, 18);
    return this.spots.map((p) => ({ x: p.x, z: p.z, r: 3 }));
  }
  override setup(level: Level) {
    super.setup(level);
    // Never leave a core inside a rock, wall or lava pool: nudge it to the nearest open ground.
    this.spots = this.spots.map((s) => level.world.findFree(s.x, s.z, 2.4));
    for (const s of this.spots) level.pickups.spawn('core', s.x, 1.6, s.z);
    level.spawnAnchors = this.spots;
  }
  update() {
    if (this.collected >= this.spots.length) this.done = true;
  }
  onCore() {
    this.collected++;
    this.level.banner(`Spark Core ${this.collected} / ${this.spots.length}`);
  }
  progressText() {
    return `${this.collected} / ${this.spots.length}`;
  }
  progress() {
    return this.collected / this.spots.length;
  }
  markers() {
    // The nearest core always gets an on-screen waypoint; once only a few are left, they all do.
    const cores = this.level.pickups.active.filter((p) => p.kind === 'core');
    const pl = this.level.player.pos;
    let near = -1, best = Infinity;
    cores.forEach((c, i) => {
      const d = (c.pos.x - pl.x) ** 2 + (c.pos.z - pl.z) ** 2;
      if (d < best) (best = d), (near = i);
    });
    return cores.map((p, i) => ({ x: p.pos.x, z: p.pos.z, color: '#ffc030', label: 'CORE', waypoint: i === near || cores.length <= 3 }));
  }
}

// ==================================================================== escort the convoy
export class EscortMission extends Mission {
  title = 'Escort the supply convoy';
  brief = 'The convoy only moves while you stay close. Keep it alive until it reaches the gate.';
  private path: THREE.Vector3[] = [];
  private seg = 0;
  private convoy!: Structure;
  private yaw = 0;
  private waiting = false;
  private travelled = 0;
  private total = 0;
  plan(half: number) {
    // zig-zag route from near spawn to the far side
    const n = 5;
    const start = new THREE.Vector3(this.rng.range(-8, 8), 0, -half * 0.6);
    this.path.push(start);
    for (let i = 1; i <= n; i++) {
      const z = -half * 0.6 + (i / n) * half * 1.4;
      const x = i === n ? this.rng.range(-10, 10) : this.rng.range(-half * 0.55, half * 0.55);
      this.path.push(new THREE.Vector3(x, 0, z));
    }
    for (let i = 1; i < this.path.length; i++) this.total += this.path[i].distanceTo(this.path[i - 1]);
    // clear a corridor along the path
    const clear: Circle[] = [];
    for (let i = 1; i < this.path.length; i++) {
      const a = this.path[i - 1], b = this.path[i];
      const steps = Math.ceil(a.distanceTo(b) / 5);
      for (let k = 0; k <= steps; k++) {
        const p = new THREE.Vector3().lerpVectors(a, b, k / steps);
        clear.push({ x: p.x, z: p.z, r: 6 });
      }
    }
    return clear;
  }
  override setup(level: Level) {
    super.setup(level);
    const s = this.path[0];
    const m = this.addModel(convoyModel, s.x, s.z);
    this.convoy = new Structure(m, 2.6, 4, 600 + 35 * this.cfg.n, () => {
      this.failed = true;
      this.failReason = 'The convoy was destroyed.';
      level.fx.explosion(_v.copy(this.convoy.pos).setY(2), 7, 0xffa040);
    });
    level.extraFriendlies.push(this.convoy);
    level.objectiveTarget = this.convoy;
    level.spawnAnchors = this.path.slice(2);
    this.yaw = Math.atan2(this.path[1].x - s.x, this.path[1].z - s.z);
  }
  update(dt: number) {
    const L = this.level;
    const c = this.convoy;
    const m = c.model;
    if (!c.alive) return;
    const p = L.player;
    const near = Math.hypot(p.pos.x - c.pos.x, p.pos.z - c.pos.z) < 20 && !p.dead;
    this.waiting = !near;
    const tgt = this.path[this.seg + 1];
    if (!tgt) {
      this.done = true;
      return;
    }
    if (near) {
      const dx = tgt.x - c.pos.x, dz = tgt.z - c.pos.z;
      const d = Math.hypot(dx, dz);
      const sp = 6.5 * dt;
      this.yaw = Math.atan2(dx, dz);
      if (d <= sp) {
        c.pos.x = tgt.x;
        c.pos.z = tgt.z;
        this.seg++;
      } else {
        c.pos.x += (dx / d) * sp;
        c.pos.z += (dz / d) * sp;
      }
      this.travelled += Math.min(sp, d);
      m.wheelSpin += sp / 0.6;
    }
    m.root.rotation.y += (this.yaw - m.root.rotation.y) * Math.min(1, dt * 4);
    m.update(dt);
  }
  override status() {
    if (!this.convoy) return '';
    const hp = `Convoy armour ${Math.ceil((this.convoy.hp / this.convoy.maxHp) * 100)}%`;
    return this.waiting ? `${hp} · Stay close — the convoy is waiting!` : hp;
  }
  progressText() {
    return `${Math.round(this.progress() * 100)}%`;
  }
  progress() {
    return Math.min(1, this.travelled / this.total);
  }
  markers() {
    const end = this.path[this.path.length - 1];
    return [
      { x: this.convoy.pos.x, z: this.convoy.pos.z, color: '#55e6ff', waypoint: true, label: 'CONVOY' },
      { x: end.x, z: end.z, color: '#40ff90', label: 'GATE' },
    ];
  }
}

export function createMission(cfg: LevelConfig): Mission | null {
  const rng = new Rng(cfg.seed ^ 0xa5a5a5);
  switch (cfg.mission) {
    case 'generators':
      return new GeneratorsMission(cfg, rng);
    case 'rescue':
      return new RescueMission(cfg, rng);
    case 'extract':
      return new ExtractMission(cfg, rng);
    case 'defend':
      return new DefendMission(cfg, rng);
    case 'cores':
      return new CoresMission(cfg, rng);
    case 'escort':
      return new EscortMission(cfg, rng);
    case 'hack':
      return new HackMission(cfg, rng);
    case 'hunt':
      return new HuntMission(cfg, rng);
    case 'basedefense':
      return new BaseDefenseMission(cfg, rng);
    case 'miniboss':
      return new MinibossMission(cfg, rng);
    case 'boss':
      return new BossMission(cfg, rng);
    default:
      return null;
  }
}

// ==================================================================== mini-boss (levels 5, 15, 25 …)
export class MinibossMission extends Mission {
  title = 'Defeat the mini-boss';
  brief = 'A Dreadforge champion guards this sector. Take it down.';
  boss: import('../entities/Enemy').Enemy | null = null;
  private at = new THREE.Vector3();
  plan(half: number) {
    this.at.set(this.rng.range(-20, 20), 0, half * 0.25);
    return [{ x: this.at.x, z: this.at.z, r: 16 }];
  }
  override setup(level: Level) {
    super.setup(level);
    const type = this.cfg.types[this.cfg.types.length - 1];
    this.boss = level.spawnEnemy(type, this.at.x, this.at.z, { mini: true, elite: false, champion: false });
    this.title = `Defeat ${this.boss.def.miniName}`;
    level.spawnAnchors = [this.at];
    level.spawnBudget = Math.round(this.cfg.enemyCount * 0.6);
    level.bossTarget = this.boss;
  }
  update() {
    if (this.boss && !this.boss.alive) this.done = true;
  }
  progressText() {
    return this.boss ? `${Math.ceil((this.boss.hp / this.boss.maxHp) * 100)}%` : '';
  }
  progress() {
    return this.boss ? 1 - this.boss.hp / this.boss.maxHp : 0;
  }
  markers() {
    return this.boss && this.boss.alive ? [{ x: this.boss.pos.x, z: this.boss.pos.z, color: '#ff3050', waypoint: true, label: 'MINI-BOSS' }] : [];
  }
}

// ==================================================================== big boss (every 10th level)
export class BossMission extends Mission {
  title = 'Defeat the boss';
  brief = 'A Dreadforge titan blocks the way. Find its glowing weak points.';
  boss: Boss | null = null;
  private doneT = 0;
  plan() {
    return [{ x: 0, z: 0, r: 34 }];
  }
  override setup(level: Level) {
    super.setup(level);
    const def = bossFor(this.cfg.n);
    this.boss = new Boss(def, level, 0, 6);
    this.title = `Defeat ${def.name}`;
    level.boss = this.boss;
    level.extraHostiles.push(this.boss);
    level.spawnEnabled = false;
  }
  update(dt: number) {
    const b = this.boss;
    if (!b) return;
    b.update(dt);
    if (b.deathDone) {
      this.doneT += dt;
      if (this.doneT > 0.9) this.done = true;
    }
  }
  progressText() {
    return this.boss ? `${Math.ceil((this.boss.hp / this.boss.maxHp) * 100)}%` : '';
  }
  progress() {
    return this.boss ? 1 - this.boss.hp / this.boss.maxHp : 0;
  }
  override status() {
    const b = this.boss;
    if (!b || !b.alive) return '';
    if (b.state === 'exhausted') return 'Weak spot exposed — ×1.5 damage!';
    if (b.state === 'phase') return 'Shielded…';
    return 'Aim for the glowing weak points (×2.5)';
  }
  markers() {
    const b = this.boss;
    if (!b || !b.alive) return [];
    const far = Math.hypot(b.pos.x - this.level.player.pos.x, b.pos.z - this.level.player.pos.z) > 40;
    return [{ x: b.pos.x, z: b.pos.z, color: '#ff3050', waypoint: far, label: 'BOSS' }];
  }
  override dispose() {
    super.dispose();
    this.boss?.dispose();
  }
}

// ==================================================================== hack terminals
interface Terminal {
  m: RobotModel;
  pos: THREE.Vector3;
  t: number;
  done: boolean;
  alerted: boolean;
}
export class HackMission extends Mission {
  title = 'Hack the data terminals';
  brief = 'Stand at each terminal until the upload finishes. Every hack alerts nearby Dreadforge units.';
  private spots: THREE.Vector3[] = [];
  private terms: Terminal[] = [];
  private readonly need = 4;
  plan(half: number) {
    this.spots = this.spread(this.cfg.terminals, half);
    return this.spots.map((p) => ({ x: p.x, z: p.z, r: 6 }));
  }
  override setup(level: Level) {
    super.setup(level);
    for (const s of this.spots) this.terms.push({ m: this.addModel(terminalModel, s.x, s.z), pos: s, t: 0, done: false, alerted: false });
    level.spawnAnchors = this.spots;
  }
  update(dt: number) {
    const L = this.level, p = L.player;
    for (const k of this.terms) {
      k.m.ch.head.y += dt * (k.done ? 0.5 : 3);
      k.m.update(dt);
      if (k.done) continue;
      const d = Math.hypot(p.pos.x - k.pos.x, p.pos.z - k.pos.z);
      if (d < 4.5 && !p.dead) {
        if (!k.alerted) {
          k.alerted = true;
          L.spawnGroup(L.pickType(), k.pos.x + rand(-14, 14), k.pos.z + rand(-14, 14), true);
          L.banner('Hack started — hold position!', 'warn');
        }
        k.t += dt;
        if (Math.random() < 0.4) L.fx.trail(_v.set(k.pos.x + rand(-0.6, 0.6), 2.4 + rand(0, 1.2), k.pos.z + rand(-0.6, 0.6)), 0xffc030, 0.2, 0.4);
        if (k.t >= this.need) {
          k.done = true;
          L.fx.ring(k.pos, 0xffc030, 0.5, 6, 0.5);
          L.fx.beam(_v.set(k.pos.x, 3, k.pos.z), new THREE.Vector3(k.pos.x, 30, k.pos.z), 0xffc030, 0.6, 0.7);
          L.audio.sfx('rescue', k.pos);
          L.banner('Terminal hacked!');
        }
      } else k.t = Math.max(0, k.t - dt * 0.35);
    }
    if (this.terms.every((k) => k.done)) this.done = true;
  }
  override status() {
    const k = this.terms.find((k) => !k.done && k.t > 0);
    return k ? `Uploading… ${Math.round((k.t / this.need) * 100)}%` : '';
  }
  progressText() {
    return `${this.terms.filter((k) => k.done).length} / ${this.terms.length}`;
  }
  progress() {
    return this.terms.filter((k) => k.done).length / this.terms.length;
  }
  markers() {
    return this.terms.filter((k) => !k.done).map((k) => ({ x: k.pos.x, z: k.pos.z, color: '#ffc030', waypoint: true, label: 'HACK' }));
  }
}

// ==================================================================== boss hunt
export class HuntMission extends Mission {
  title = 'Boss hunt';
  brief = 'A Dreadforge champion is roaming the zone. Follow its signal, then take it down.';
  target: import('../entities/Enemy').Enemy | null = null;
  private at = new THREE.Vector3();
  private sig = new THREE.Vector3();
  private sigT = 0;
  plan(half: number) {
    const p = this.spread(1, half, half * 0.9, 10)[0] ?? new THREE.Vector3(0, 0, half * 0.5);
    this.at.copy(p);
    return [{ x: p.x, z: p.z, r: 10 }];
  }
  override setup(level: Level) {
    super.setup(level);
    const pool = this.cfg.types.filter((t) => !ENEMIES[t].flying);
    const type = pool[Math.floor(this.rng.next() * pool.length)] ?? 'grunt';
    this.target = level.spawnEnemy(type, this.at.x, this.at.z, { mini: true, elite: false, champion: false });
    this.title = `Hunt down ${this.target.def.miniName}`;
    level.bossTarget = this.target;
    level.spawnBudget = Math.round(this.cfg.enemyCount * 0.7);
    this.sig.copy(this.at);
  }
  update(dt: number) {
    const t = this.target;
    if (!t) return;
    if (!t.alive) this.done = true;
    this.sigT -= dt;
    if (this.sigT <= 0) {
      this.sigT = 4;
      this.sig.set(t.pos.x + rand(-14, 14), 0, t.pos.z + rand(-14, 14));
    }
  }
  private near() {
    const t = this.target, p = this.level.player;
    return !!t && Math.hypot(t.pos.x - p.pos.x, t.pos.z - p.pos.z) < 45 * p.stats.radarMul;
  }
  override status() {
    return this.near() ? 'Target in sight!' : 'Signal is approximate — get closer';
  }
  progressText() {
    return this.target ? `${Math.ceil((this.target.hp / this.target.maxHp) * 100)}%` : '';
  }
  progress() {
    return this.target ? 1 - this.target.hp / this.target.maxHp : 0;
  }
  markers() {
    const t = this.target;
    if (!t || !t.alive) return [];
    return this.near()
      ? [{ x: t.pos.x, z: t.pos.z, color: '#ff3050', waypoint: true, label: 'TARGET' }]
      : [{ x: this.sig.x, z: this.sig.z, color: '#ff9a50', waypoint: true, label: 'SIGNAL' }];
  }
}

// ==================================================================== base-defence waves
interface Turret {
  m: RobotModel;
  pos: THREE.Vector3;
  cd: number;
  yaw: number;
}
export class BaseDefenseMission extends Mission {
  title = 'Defend the Forge Base';
  brief = 'The Dreadforge is assaulting the Forge Base. Protect the Power Core through every wave. Your Defence Turrets fight with you.';
  private at = new THREE.Vector3();
  private core!: Structure;
  private turrets: Turret[] = [];
  private wave = 0;
  private gap = 3;
  private dmg = 10;
  plan(half: number) {
    this.at.set(0, 0, -half * 0.3);
    return [{ x: this.at.x, z: this.at.z, r: 24 }];
  }
  override setup(level: Level) {
    super.setup(level);
    const a = this.at;
    const m = this.addModel(beaconModel, a.x, a.z, 1.3);
    this.core = new Structure(m, 3.5, 11, 900 + 45 * this.cfg.n, () => {
      this.failed = true;
      this.failReason = 'The Power Core was destroyed.';
      level.fx.explosion(_v.copy(a).setY(5), 10, 0x55e6ff);
    });
    level.extraFriendlies.push(this.core);
    level.objectiveTarget = this.core;
    level.forceAggro = true;
    level.spawnEnabled = false;
    // walls: four segments with gaps on the diagonals
    const R = 17;
    for (const [dx, dz, rot] of [[0, R, 0], [0, -R, 0], [R, 0, Math.PI / 2], [-R, 0, Math.PI / 2]] as const) {
      const w = this.addModel(wallModel, a.x + dx, a.z + dz);
      w.root.rotation.y = rot;
      const hx = rot ? 0.9 : 4.6, hz = rot ? 4.6 : 0.9;
      level.world.addSolid(a.x + dx - hx, a.x + dx + hx, a.z + dz - hz, a.z + dz + hz, 3.4);
    }
    const lvl = level.game.save.buildings.turrets.lvl;
    const n = 2 + lvl;
    this.dmg = (8 + this.cfg.n * 0.5) * (1 + lvl * 0.25);
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + Math.PI / 4;
      const pos = new THREE.Vector3(a.x + Math.cos(ang) * 11, 0, a.z + Math.sin(ang) * 11);
      this.turrets.push({ m: this.addModel(turretModel, pos.x, pos.z), pos, cd: rand(0, 1), yaw: 0 });
      level.world.addSolid(pos.x - 1.2, pos.x + 1.2, pos.z - 1.2, pos.z + 1.2, 2.2);
    }
    const h = level.world.half - 14;
    level.spawnAnchors = [new THREE.Vector3(-h, 0, h), new THREE.Vector3(h, 0, h), new THREE.Vector3(0, 0, h), new THREE.Vector3(-h, 0, 0), new THREE.Vector3(h, 0, 0)];
  }
  private startWave() {
    const L = this.level;
    this.wave++;
    L.banner(`WAVE ${this.wave} / ${this.cfg.waves}`, 'big', 2.4);
    L.audio.sfx('roar');
    const count = 6 + this.wave * 3 + Math.floor(this.cfg.n / 12);
    let spawned = 0;
    for (let g = 0; spawned < count && g < 20; g++) {
      const an = L.spawnAnchors[g % L.spawnAnchors.length];
      spawned += L.spawnGroup(L.pickType(), an.x + rand(-8, 8), an.z + rand(-8, 8), true);
    }
    L.spawned += spawned;
  }
  update(dt: number) {
    const L = this.level;
    this.core.model.ch.head.y += dt * 1.5;
    this.core.model.update(dt);
    // turrets
    for (const t of this.turrets) {
      let best: import('../entities/Enemy').Enemy | null = null, bd = 42;
      for (const e of L.enemies) {
        if (!e.alive) continue;
        const d = Math.hypot(e.pos.x - t.pos.x, e.pos.z - t.pos.z);
        if (d < bd) (bd = d), (best = e);
      }
      t.cd -= dt;
      if (best) {
        const want = Math.atan2(best.pos.x - t.pos.x, best.pos.z - t.pos.z);
        t.yaw = want;
        t.m.ch.head.y = want;
        if (t.cd <= 0) {
          t.cd = 0.55;
          const from = new THREE.Vector3(t.pos.x + Math.sin(want) * 1.6, 2.5, t.pos.z + Math.cos(want) * 1.6);
          const vel = new THREE.Vector3(best.pos.x, best.pos.y + best.height * 0.5, best.pos.z).sub(from).normalize().multiplyScalar(60);
          L.projectiles.spawn({ pos: from, vel, dmg: this.dmg, team: 'player', size: 0.9, color: 0x55e6ff });
          L.fx.flash(from, 0x55e6ff, 0.3, 1.2, 0.1);
        }
      }
      t.m.update(dt);
    }
    const alive = L.enemies.some((e) => e.alive);
    if (!alive) {
      if (this.wave >= this.cfg.waves) {
        this.done = true;
        return;
      }
      this.gap -= dt;
      if (this.gap <= 0) {
        this.startWave();
        this.gap = 4;
      }
    }
  }
  override status() {
    return `Core integrity ${Math.ceil((this.core.hp / this.core.maxHp) * 100)}%`;
  }
  progressText() {
    return `Wave ${Math.max(1, this.wave)} / ${this.cfg.waves}`;
  }
  progress() {
    return Math.max(0, this.wave - 1) / this.cfg.waves + (this.wave && !this.level.enemies.some((e) => e.alive) ? 1 / this.cfg.waves : 0);
  }
  markers() {
    return [{ x: this.at.x, z: this.at.z, color: '#55e6ff', waypoint: true, label: 'CORE' }];
  }
}
