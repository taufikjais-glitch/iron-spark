import * as THREE from 'three';
import { angleDiff, clamp, damp, dampAngle, wrapAngle } from '../core/math';
import { rand } from '../core/Rng';
import type { BossDef, MoveId } from '../data/bosses';
import type { EnemyType } from '../data/enemies';
import { RobotModel, type Channel, type V3 } from '../render/ModelKit';
import type { Level } from '../world/Level';
import type { HitInfo, Hittable } from './types';

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _d = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

type State = 'intro' | 'idle' | 'attack' | 'exhausted' | 'phase' | 'dead';

interface Wave {
  x: number;
  z: number;
  r: number;
  speed: number;
  max: number;
  dmg: number;
  hit: boolean;
}

/**
 * A giant boss: 3 phases (100 / 66 / 33 % HP), a pool of telegraphed attack patterns per phase,
 * glowing weak points (×2.5 damage), stun windows ("exhausted": ×1.5 damage), a cinematic
 * intro handled by Level, and a slow-motion death sequence.
 *
 * Attacks are written as small timelines: `after(t, fn)` schedules events relative to the move start
 * (scaled by phase tempo) and `tick` runs per-frame logic (dashes, sweeping lasers).
 */
export class Boss implements Hittable {
  readonly pos = new THREE.Vector3();
  readonly model: RobotModel;
  readonly name: string;
  readonly radius: number;
  readonly height: number;
  readonly weakRadius = 3.6;
  yaw = 0;
  hp: number;
  maxHp: number;
  phase = 1;
  alive = true;
  hitColor = 0xffc040;
  state: State = 'intro';
  /** Vexor: 0 robot / 1 vehicle. */
  form: 0 | 1 = 0;
  deathDone = false;

  private clock = 0;
  private stateT = 0;
  private events: { t: number; fn: () => void }[] = [];
  private tick: ((dt: number, t: number) => void) | null = null;
  private moveStart = 0;
  private moveEnd = 0;
  private lastMove: MoveId | null = null;
  private movesDone = 0;
  private nextIn = 2;
  private exhaustDur = 0;
  private waves: Wave[] = [];
  private pose: Partial<Record<Channel, V3>> = {};
  private walk = 0;
  private walkSpeed = 0;
  private hoverY: number;
  private strafe = 1;
  private deathT = 0;
  private boomT = 0;
  private dmgMul: number;
  private aggression: number;
  private tint = 0;

  constructor(
    readonly def: BossDef,
    private L: Level,
    x: number,
    z: number,
  ) {
    this.name = def.name;
    this.model = new RobotModel(def.model(), def.scale);
    this.radius = def.radius;
    this.height = def.height;
    const c = L.cfg;
    this.maxHp = this.hp = Math.round(def.baseHp * c.bossHpMul);
    this.dmgMul = c.dmgMul;
    this.aggression = c.aggression;
    this.hoverY = def.hover ?? 0;
    this.pos.set(x, this.hoverY, z);
    this.yaw = Math.PI; // face the player spawn (−z)
    if (def.transforms) {
      this.form = 1;
      this.model.morph = 1;
    }
    L.game.renderer.scene.add(this.model.root);
    this.sync();
  }

  get tempo() {
    return this.phase === 1 ? 1 : this.phase === 2 ? 0.85 : 0.72;
  }
  get player() {
    return this.L.player;
  }
  get untargetable() {
    return this.state === 'intro';
  }

  // =========================================================================== Hittable
  weakPoints(): THREE.Vector3[] {
    const list = this.form === 1 && this.def.weakVehicle ? this.def.weakVehicle : this.def.weak;
    return list.map((p) => this.local(p, new THREE.Vector3()));
  }

  takeHit(h: HitInfo): number {
    if (!this.alive || this.state === 'intro' || this.state === 'phase') {
      if (this.alive && this.state === 'phase') this.hitColor = 0x9a9aff;
      return 0;
    }
    let dmg = h.dmg;
    if (this.state === 'exhausted') dmg *= 1.5;
    this.hitColor = h.crit ? 0xffe060 : 0xffc040;
    // never skip a phase in one blow
    const floor = this.phase === 1 ? this.maxHp * 0.66 : this.phase === 2 ? this.maxHp * 0.33 : 0;
    const before = this.hp;
    this.hp = Math.max(floor, this.hp - dmg);
    this.model.flash(0.06);
    if (this.hp <= 0) this.die();
    else if (this.hp <= floor + 0.01 && this.phase < 3) this.enterPhase(this.phase + 1);
    return before - this.hp;
  }

  /** Model-space point → world space. */
  local(p: V3, out: THREE.Vector3) {
    const s = this.def.scale;
    out.set(p[0] * s, p[1] * s, p[2] * s).applyAxisAngle(UP, this.yaw);
    return out.add(this.pos);
  }

  private muzzle(out: THREE.Vector3, i = -1) {
    const list = this.form === 1 && this.def.muzzlesVehicle ? this.def.muzzlesVehicle : this.def.muzzles;
    const m = list[i < 0 ? Math.floor(Math.random() * list.length) : i % list.length];
    return this.local(m, out);
  }

  // =========================================================================== lifecycle
  /** Called by the level when the intro cinematic ends. */
  activate() {
    this.state = 'idle';
    this.stateT = 0;
    this.nextIn = 1.2;
  }

  private after(t: number, fn: () => void) {
    this.events.push({ t: this.clock + t * this.tempo, fn });
  }

  private enterPhase(p: number) {
    this.phase = p;
    this.events.length = 0;
    this.tick = null;
    this.state = 'phase';
    this.stateT = 0;
    const L = this.L;
    L.banner(`PHASE ${p} — ${this.def.taunts[p - 2]}`, 'warn', 3);
    L.audio.sfx('roar', this.pos);
    L.shake(0.8);
    L.hitStop(0.12);
    this.tint = p === 3 ? 0.14 : 0.06;
    this.model.setTint(0xff2020, this.tint);
    this.setPose({ armL: [-2.6, 0, 0.4], armR: [-2.6, 0, -0.4], head: [-0.5, 0, 0], torso: [0.25, 0, 0] });
    // knock the player back with a roar shockwave and call reinforcements
    L.fx.ring(this.pos, this.def.color, this.radius, 26, 0.7);
    L.fx.flash(_v.copy(this.pos).setY(this.pos.y + this.height * 0.5), this.def.color, 1, 5, 0.3);
    const d = this.player.pos.distanceTo(this.pos);
    if (d < this.radius + 10) L.damagePlayer(8 * this.dmgMul, this.pos, false, 26);
    this.summon(1 + p);
  }

  private die() {
    this.alive = false;
    this.state = 'dead';
    this.events.length = 0;
    this.tick = null;
    this.waves.length = 0;
    this.deathT = 0;
    const L = this.L;
    L.game.slowMo(2.6, 0.18);
    L.audio.sfx('explosionBig', this.pos);
    L.shake(1);
    L.hitStop(0.25);
    L.banner(`${this.name.toUpperCase()} DESTROYED`, 'big', 3.5);
    this.setPose({ armL: [-0.6, 0, 0.9], armR: [-0.6, 0, -0.9], head: [0.7, 0, 0], torso: [0.4, 0, 0] });
  }

  // =========================================================================== update
  update(dt: number) {
    this.clock += dt;
    this.stateT += dt;
    if (this.state === 'dead') return this.updateDeath(dt);
    if (this.events.length) {
      const due = this.events.filter((e) => e.t <= this.clock);
      if (due.length) {
        this.events = this.events.filter((e) => e.t > this.clock);
        for (const e of due) if (this.alive) e.fn();
      }
    }
    if (this.tick) this.tick(dt, this.clock - this.moveStart);
    this.updateWaves(dt);

    const p = this.player;
    const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    const toYaw = Math.atan2(dx, dz);
    this.walkSpeed = 0;

    switch (this.state) {
      case 'intro':
        break;
      case 'idle': {
        this.setPose({});
        if (this.def.speed > 0) {
          let mx = 0, mz = 0;
          const sp = this.def.speed * (this.form === 1 ? 1.5 : 1) * (1 + (this.phase - 1) * 0.12);
          if (dist > 24) {
            mx = dx / dist;
            mz = dz / dist;
          } else if (dist > this.radius + 3) {
            // circle the player
            mx = (-dz / dist) * this.strafe * 0.6 + (dx / dist) * 0.25;
            mz = (dx / dist) * this.strafe * 0.6 + (dz / dist) * 0.25;
          }
          if (mx || mz) {
            this.pos.x += mx * sp * dt;
            this.pos.z += mz * sp * dt;
            this.walkSpeed = sp;
          }
          if (Math.random() < dt * 0.3) this.strafe *= -1;
        }
        this.yaw = dampAngle(this.yaw, toYaw, this.def.speed > 0 ? 3 : 1.8, dt);
        if (this.hoverY > 0) this.pos.y = damp(this.pos.y, this.hoverY + Math.sin(this.clock * 1.3) * 0.5, 2, dt);
        this.nextIn -= dt;
        this.stompCd -= dt;
        if (dist < this.radius + 3.5 && this.pos.y < 1 && this.nextIn < 1.2 && this.stompCd <= 0) {
          this.stompCd = 5;
          this.startMove('stomp');
        }
        else if (this.nextIn <= 0 && !p.dead) {
          const m = this.pickMove();
          if (m) this.startMove(m);
        }
        break;
      }
      case 'attack':
        if (this.clock >= this.moveEnd) this.endMove();
        break;
      case 'exhausted':
        this.setPose({ armL: [0.4, 0, 0.5], armR: [0.4, 0, -0.5], head: [0.6, 0, 0], torso: [0.35, 0, 0] });
        this.model.setTint(0xffffff, 0.12 + Math.abs(Math.sin(this.clock * 6)) * 0.12);
        if (this.stateT >= this.exhaustDur) {
          this.model.setTint(0xff2020, this.tint);
          this.state = 'idle';
          this.stateT = 0;
          this.nextIn = 0.6;
        }
        break;
      case 'phase':
        if (this.stateT > 2.4) {
          this.state = 'idle';
          this.stateT = 0;
          this.nextIn = 0.4;
        }
        break;
    }
    this.keepInArena();
    this.pushPlayer();
    this.animate(dt);
    this.sync();
  }

  private sync() {
    this.model.root.position.copy(this.pos);
    this.model.root.rotation.y = this.yaw;
  }

  private keepInArena() {
    const lim = this.L.world.half - this.radius - 4;
    this.pos.x = clamp(this.pos.x, -lim, lim);
    this.pos.z = clamp(this.pos.z, -lim, lim);
    // stay near the arena centre so the fight has room
    const r = Math.hypot(this.pos.x, this.pos.z);
    if (r > 44) {
      this.pos.x *= 44 / r;
      this.pos.z *= 44 / r;
    }
  }

  private pushPlayer() {
    const p = this.player;
    if (p.dead || p.pos.y > this.pos.y + this.height * 0.8) return;
    const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    const r = this.radius * 0.85 + p.radius;
    if (d < r && d > 1e-4 && p.pos.y < this.pos.y + this.height * 0.6 && this.pos.y < 2) {
      p.pos.x = this.pos.x + (dx / d) * r;
      p.pos.z = this.pos.z + (dz / d) * r;
    }
  }

  private setPose(p: Partial<Record<Channel, V3>>) {
    this.pose = p;
  }

  private animate(dt: number) {
    const m = this.model;
    const g = this.def.gait;
    this.walk += dt * (this.walkSpeed > 0 ? 3.2 + this.walkSpeed * 0.12 : 0);
    const sw = this.walkSpeed > 0 ? 1 : 0;
    const chans: Channel[] = ['legL', 'legR', 'armL', 'armR', 'head', 'torso'];
    for (const c of chans) {
      const target = this.pose[c];
      let tx = target ? target[0] : 0, ty = target ? target[1] : 0, tz = target ? target[2] : 0;
      if (!target) {
        if (c === 'legL') tx = Math.sin(this.walk) * 0.5 * sw;
        if (c === 'legR') tx = -Math.sin(this.walk) * 0.5 * sw;
        if (g === 'biped') {
          if (c === 'armL') tx = -Math.sin(this.walk) * 0.35 * sw;
          if (c === 'armR') tx = Math.sin(this.walk) * 0.35 * sw;
        }
        if (g === 'float') {
          if (c === 'armL') ty = this.clock * 0.9;
          if (c === 'armR') ty = -this.clock * 0.6;
          if (c === 'legL' || c === 'legR') tx = Math.sin(this.clock * 2 + (c === 'legL' ? 0 : 2)) * 0.3;
        }
        if (c === 'head' && g !== 'float') tx = Math.sin(this.clock * 1.4) * 0.05;
      }
      const e = m.ch[c];
      if (g === 'float' && (c === 'armL' || c === 'armR') && !target) {
        e.set(e.x, ty, e.z);
        continue;
      }
      const k = this.state === 'attack' ? 10 : 6;
      e.set(damp(e.x, tx, k, dt), damp(e.y, ty, k, dt), damp(e.z, tz, k, dt));
    }
    m.bob = this.walkSpeed > 0 ? Math.abs(Math.sin(this.walk)) * 0.12 : Math.sin(this.clock * 2) * 0.04;
    if (this.def.transforms) m.morph = damp(m.morph, this.form, 5.5, dt);
    m.wheelSpin += this.walkSpeed * dt * 0.8 * this.form;
    m.update(dt);
  }

  // =========================================================================== shared helpers
  private dmg(base: number) {
    return base * this.dmgMul;
  }

  private shockwave(x: number, z: number, max: number, dmg: number, speed = 20) {
    this.waves.push({ x, z, r: 0, speed, max, dmg, hit: false });
    this.L.fx.ring(_v.set(x, 0, z), this.def.color, 0.5, max, max / speed, 0.25);
  }

  private updateWaves(dt: number) {
    const p = this.player;
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.r += w.speed * dt;
      if (!w.hit && !p.dead) {
        const d = Math.hypot(p.pos.x - w.x, p.pos.z - w.z);
        if (Math.abs(d - w.r) < 1.3 && p.pos.y < 1.1) {
          w.hit = true;
          this.L.damagePlayer(w.dmg, _v.set(w.x, 0, w.z), false, 14);
          p.vel.y = Math.max(p.vel.y, 6);
        }
      }
      if (w.r >= w.max) this.waves.splice(i, 1);
    }
  }

  private summon(n: number) {
    const L = this.L;
    const alive = L.enemies.filter((e) => e.alive).length;
    n = Math.min(n, 9 - alive);
    if (n <= 0) return;
    const pool = L.cfg.types.filter((t) => t !== 'juggernaut' && t !== 'warden') as EnemyType[];
    for (let i = 0; i < n; i++) {
      const a = this.yaw + (i / n) * Math.PI * 2 + 0.4;
      const t = pool[Math.floor(Math.random() * pool.length)] ?? 'grunt';
      const e = L.spawnEnemy(t, this.pos.x + Math.sin(a) * (this.radius + 6), this.pos.z + Math.cos(a) * (this.radius + 6));
      e.alert();
    }
  }

  private fire(from: THREE.Vector3, dir: THREE.Vector3, speed: number, dmg: number, o: { kind?: 'bolt' | 'orb'; size?: number; life?: number; turn?: number } = {}) {
    this.L.projectiles.spawn({
      pos: from,
      vel: _w.copy(dir).multiplyScalar(speed),
      dmg: this.dmg(dmg),
      team: 'enemy',
      kind: o.kind ?? 'bolt',
      size: o.size ?? 1.6,
      color: this.def.color,
      life: o.life ?? 4,
      turn: o.turn ?? 0,
      target: o.turn ? this.L.playerTarget : null,
      radius: 0.6 * (o.size ?? 1.6) * 0.6,
      knock: 6,
    });
  }

  private aimAt(from: THREE.Vector3, lead = 0.4) {
    const p = this.player;
    _d.set(p.pos.x + p.vel.x * lead, p.pos.y + 1.4, p.pos.z + p.vel.z * lead).sub(from).normalize();
    return _d;
  }

  // =========================================================================== move selection
  private sinceTransform = 0;
  private stompCd = 0;
  private pickMove(): MoveId | null {
    const def = this.def;
    let pool = def.phases[this.phase - 1].slice();
    if (def.transforms) {
      // Warlord Vexor transforms between tank and robot every few moves
      if (this.sinceTransform >= 3) {
        this.sinceTransform = 0;
        this.transform();
        return null;
      }
      const vm = def.vehicleMoves ?? [];
      pool = pool.filter((m) => (this.form === 1 ? vm.includes(m) : !vm.includes(m) || m === 'fan'));
    }
    if (this.hoverY > 0 && this.pos.y < 1 && pool.includes('dive')) pool = pool.filter((m) => m !== 'dive');
    const dist = this.player.pos.distanceTo(this.pos);
    if (dist > 40) pool = pool.filter((m) => m !== 'stomp' && m !== 'shockwave') as MoveId[];
    const choices = pool.filter((m) => m !== this.lastMove);
    return choices[Math.floor(Math.random() * choices.length)] ?? pool[0];
  }

  private transform() {
    const L = this.L;
    this.form = this.form === 1 ? 0 : 1;
    L.audio.sfx(this.form === 1 ? 'transformOut' : 'transformIn', this.pos);
    L.fx.burst(_v.copy(this.pos).setY(4), this.def.color, 40, 12, 0.3, 0.6, 6);
    L.fx.ring(this.pos, this.def.color, 2, 14, 0.5);
    L.banner(this.form === 1 ? 'Vexor transforms — TANK MODE' : 'Vexor transforms — WARLORD MODE', 'warn', 2);
    this.lastMove = null;
    this.state = 'attack';
    this.stateT = 0;
    this.moveStart = this.clock;
    this.moveEnd = this.clock + 1.1;
  }

  private endMove() {
    this.tick = null;
    this.state = 'idle';
    this.stateT = 0;
    this.movesDone++;
    this.sinceTransform++;
    const gap = (1.5 - this.aggression * 0.8) * this.tempo;
    this.nextIn = gap + rand(0, 0.6);
    // every few moves the boss vents and opens a damage window
    if (this.movesDone % 4 === 0 && this.lastMove !== 'stomp') this.exhaust(2.2, 'VENTING — STRIKE NOW!');
  }

  private exhaust(dur: number, msg: string) {
    this.tick = null;
    this.events.length = 0;
    this.state = 'exhausted';
    this.stateT = 0;
    this.exhaustDur = dur;
    this.L.banner(msg, 'info', 1.6);
    this.L.fx.smoke(_v.copy(this.pos).setY(this.pos.y + this.height * 0.7), 10, 2.2);
    this.L.audio.sfx('sizzle', this.pos);
  }

  private startMove(m: MoveId) {
    this.lastMove = m;
    this.state = 'attack';
    this.stateT = 0;
    this.moveStart = this.clock;
    this.events.length = 0;
    this.tick = null;
    const dur = this.runMove(m);
    this.moveEnd = this.clock + dur * this.tempo;
  }

  // =========================================================================== the attack library
  /** Starts move `m`; returns its duration (before tempo). */
  private runMove(m: MoveId): number {
    const L = this.L;
    const p = this.player;
    const col = this.def.color;
    const T = this.tempo;
    switch (m) {
      case 'stomp': {
        this.setPose({ legL: [-0.9, 0, 0], armL: [-1.6, 0, 0.3], armR: [-1.6, 0, -0.3] });
        const r = this.radius + 5;
        L.fx.telegraph(this.pos.x, this.pos.z, r, 0.65 * T);
        this.after(0.65, () => {
          this.setPose({ legL: [0.2, 0, 0], armL: [0.3, 0, 0.3], armR: [0.3, 0, -0.3] });
          L.areaDamageFriendly(this.pos, r, this.dmg(18), 18, false);
          this.shockwave(this.pos.x, this.pos.z, r + 6, this.dmg(8), 24);
          L.fx.burst(_v.copy(this.pos).setY(0.4), 0xb0a090, 30, 12, 0.35, 0.5, 8);
          L.shake(0.5, this.pos);
          L.audio.sfx('slam', this.pos);
        });
        return 1.4;
      }

      case 'slam': {
        const s = this.pos.clone();
        const tgt = new THREE.Vector3(p.pos.x + p.vel.x * 0.4, 0, p.pos.z + p.vel.z * 0.4);
        const lim = 40;
        if (tgt.length() > lim) tgt.setLength(lim);
        const air = 1.15;
        L.fx.telegraph(tgt.x, tgt.z, 8, (air + 0.35) * T);
        this.setPose({ armL: [-2.8, 0, 0.3], armR: [-2.8, 0, -0.3], legL: [-0.5, 0, 0], legR: [-0.5, 0, 0] });
        L.audio.sfx('whoosh', this.pos);
        this.after(0.35, () => {
          const t0 = this.clock;
          this.tick = () => {
            const k = clamp((this.clock - t0) / (air * T), 0, 1);
            this.pos.lerpVectors(s, tgt, k);
            this.pos.y = Math.sin(k * Math.PI) * 14 + (1 - k) * s.y;
            this.yaw = dampAngle(this.yaw, Math.atan2(tgt.x - s.x, tgt.z - s.z), 4, 1 / 60);
          };
        });
        this.after(0.35 + air, () => {
          this.tick = null;
          this.pos.copy(tgt);
          this.setPose({ armL: [0.5, 0, 0.4], armR: [0.5, 0, -0.4], torso: [0.3, 0, 0] });
          L.areaDamageFriendly(tgt, 8, this.dmg(30), 20, false);
          this.shockwave(tgt.x, tgt.z, 20, this.dmg(12), 18);
          if (this.phase === 3) this.after(0.35, () => this.shockwave(tgt.x, tgt.z, 22, this.dmg(12), 22));
          L.fx.explosion(_v.copy(tgt).setY(0.5), 6, col);
          L.fx.chunks(_v, 0x6a6058, 20, 14, 0.6);
          L.shake(0.9, tgt);
          L.hitStop(0.06);
          L.audio.sfx('slam', tgt);
        });
        return 0.35 + air + 1.3;
      }

      case 'shockwave': {
        const n = this.phase === 3 ? 4 : 3;
        for (let i = 0; i < n; i++) {
          this.after(0.25 + i * 0.75, () => this.setPose({ armL: [-2.5, 0, 0.3], armR: [-2.5, 0, -0.3] }));
          this.after(0.6 + i * 0.75, () => {
            this.setPose({ armL: [0.6, 0, 0.3], armR: [0.6, 0, -0.3], torso: [0.35, 0, 0] });
            this.shockwave(this.pos.x, this.pos.z, 34, this.dmg(14), 15 + i * 2);
            L.fx.burst(_v.copy(this.pos).setY(0.4), col, 20, 10, 0.3, 0.5, 6);
            L.shake(0.35, this.pos);
            L.audio.sfx('slam', this.pos);
          });
        }
        L.banner('JUMP over the shockwaves!', 'info', 1.5);
        return 0.6 + n * 0.75 + 0.6;
      }

      case 'charge': {
        const dir = new THREE.Vector3(p.pos.x - this.pos.x, 0, p.pos.z - this.pos.z).normalize();
        this.yaw = Math.atan2(dir.x, dir.z);
        const len = Math.min(70, this.pos.distanceTo(p.pos) + 18);
        for (let i = 1; i * 4 < len; i++) L.fx.telegraph(this.pos.x + dir.x * i * 4, this.pos.z + dir.z * i * 4, this.radius * 0.9, 0.85 * T, 0xff5020);
        this.setPose({ head: [0.3, 0, 0], armL: [-1.2, 0, 0.4], armR: [-1.2, 0, -0.4], torso: [0.3, 0, 0] });
        L.audio.sfx('charge', this.pos);
        let traveled = 0;
        let hitPlayer = false;
        this.after(0.85, () => {
          L.audio.sfx('whoosh', this.pos);
          this.tick = (dt) => {
            const sp = 44;
            this.pos.addScaledVector(dir, sp * dt);
            traveled += sp * dt;
            this.walkSpeed = 20;
            if (Math.random() < 0.6) L.fx.burst(_v.copy(this.pos).setY(0.3), 0xb0a080, 3, 6, 0.4, 0.5, 4);
            if (!hitPlayer && !p.dead && Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z) < this.radius + 1.4 && p.pos.y < this.height * 0.6) {
              hitPlayer = true;
              L.damagePlayer(this.dmg(32), this.pos, false, 30);
              p.vel.y = 9;
            }
            _v.copy(this.pos);
            _v.y = 2;
            const wall = L.world.collide(_v, this.radius * 0.7);
            if (wall || traveled >= len || Math.hypot(this.pos.x, this.pos.z) > 43) {
              this.tick = null;
              this.moveEnd = this.clock;
              if (wall) {
                L.shake(0.8, this.pos);
                L.fx.explosion(_v.copy(this.pos).addScaledVector(dir, this.radius).setY(2), 4, 0xffc080);
                L.audio.sfx('crash', this.pos);
                this.exhaust(2.8, `${this.name} is STUNNED!`);
              }
            }
          };
        });
        return 0.85 + 2.2;
      }

      case 'fan': {
        const volleys = this.phase === 3 ? 4 : 3;
        const n = 5 + this.phase * 2;
        this.setPose({ armR: [-1.5, 0, 0], armL: [-1.5, 0, 0] });
        for (let v = 0; v < volleys; v++)
          this.after(0.55 + v * 0.55, () => {
            const from = this.muzzle(new THREE.Vector3(), v);
            const base = this.aimAt(from, 0.3).clone();
            const yaw0 = Math.atan2(base.x, base.z);
            for (let i = 0; i < n; i++) {
              const a = yaw0 + (i - (n - 1) / 2) * 0.13 + (v % 2 ? 0.065 : 0);
              _d.set(Math.sin(a), base.y, Math.cos(a)).normalize();
              this.fire(from, _d, 26, 9);
            }
            L.fx.flash(from, col, 0.5, 2.4, 0.15);
            L.audio.sfx('enemyShot', from);
          });
        return 0.55 + volleys * 0.55 + 0.5;
      }

      case 'spiral': {
        const arms = 1 + this.phase;
        const dur = 3.6;
        let a = this.yaw;
        let acc = 0;
        this.setPose({ armL: [-1.6, 0, 1.2], armR: [-1.6, 0, -1.2] });
        L.audio.sfx('charge', this.pos);
        this.after(0.6, () => {
          this.tick = (dt) => {
            acc += dt;
            this.yaw = wrapAngle(this.yaw + dt * 0.8);
            while (acc > 0.1) {
              acc -= 0.1;
              a += 0.32;
              const from = _w.set(this.pos.x, this.pos.y + Math.min(3, this.height * 0.3), this.pos.z).clone();
              for (let k = 0; k < arms; k++) {
                const aa = a + (k / arms) * Math.PI * 2;
                this.fire(from, _d.set(Math.sin(aa), 0, Math.cos(aa)), 17, 8, { size: 1.4 });
              }
              L.audio.sfx('enemyShot', this.pos);
            }
          };
        });
        this.after(0.6 + dur, () => (this.tick = null));
        return 0.6 + dur + 0.6;
      }

      case 'nova': {
        const rings = this.phase === 3 ? 3 : 2;
        this.setPose({ armL: [-2.4, 0, 1.0], armR: [-2.4, 0, -1.0], head: [-0.3, 0, 0] });
        L.fx.flash(_v.copy(this.pos).setY(this.height * 0.5), col, 1, 6, 0.8);
        for (let r = 0; r < rings; r++)
          this.after(0.8 + r * 0.6, () => {
            const n = 22 + this.phase * 4;
            const from = _v.copy(this.pos).setY(1.6);
            for (let i = 0; i < n; i++) {
              const aa = (i / n) * Math.PI * 2 + r * 0.12;
              this.fire(from, _d.set(Math.sin(aa), 0, Math.cos(aa)), 12, 11, { kind: 'orb', size: 1.5, life: 5 });
            }
            L.fx.ring(this.pos, col, 1, 10, 0.4);
            L.audio.sfx('explosion', this.pos);
          });
        return 0.8 + rings * 0.6 + 0.6;
      }

      case 'mortar': {
        const n = 6 + this.phase * 3;
        this.setPose({ armL: [-2.8, 0, 0.2], armR: [-2.8, 0, -0.2], head: [-0.4, 0, 0] });
        for (let i = 0; i < n; i++)
          this.after(0.4 + i * 0.13, () => {
            const from = this.muzzle(new THREE.Vector3());
            const spread = i === 0 ? 0 : 13;
            const tx = p.pos.x + p.vel.x * 0.8 + rand(-spread, spread), tz = p.pos.z + p.vel.z * 0.8 + rand(-spread, spread);
            const t = 1.35;
            L.fx.telegraph(tx, tz, 3.8, t, 0xff6020);
            L.projectiles.lob(from, tx, tz, t, 30, { dmg: this.dmg(18), team: 'enemy', splash: 3.8, color: col, size: 2.2, knock: 10 });
            L.audio.sfx('mortar', from);
          });
        return 0.4 + n * 0.13 + 1.6;
      }

      case 'meteor': {
        const n = 10 + this.phase * 4;
        this.setPose({ armL: [-3.0, 0, 0.4], armR: [-3.0, 0, -0.4], head: [-0.7, 0, 0] });
        L.audio.sfx('roar', this.pos);
        L.banner('METEOR STORM!', 'warn', 1.5);
        for (let i = 0; i < n; i++)
          this.after(0.5 + i * 0.2, () => {
            const tx = p.pos.x + rand(-16, 16) * (i % 3 === 0 ? 0.2 : 1), tz = p.pos.z + rand(-16, 16) * (i % 3 === 0 ? 0.2 : 1);
            L.fx.telegraph(tx, tz, 4.2, 1.1, 0xff4010);
            L.projectiles.spawn({ pos: _v.set(tx + 6, 44, tz + 4), vel: _w.set(-6 / 1.1, -40, -4 / 1.1), dmg: this.dmg(20), team: 'enemy', kind: 'shell', splash: 4.2, size: 3, color: 0xff7a30, life: 1.1, knock: 12, radius: 0.8 });
          });
        return 0.5 + n * 0.2 + 1.2;
      }

      case 'laser': {
        const charge = 1.2;
        const sweep = 2.6 + (this.phase - 1) * 0.4;
        const from = new THREE.Vector3();
        const base = Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z);
        const side = Math.random() < 0.5 ? 1 : -1;
        const arc = 1.25;
        this.setPose({ head: [0.15, 0, 0], armR: [-1.5, 0, 0], armL: [-1.5, 0, 0] });
        L.audio.sfx('charge', this.pos);
        L.banner('LASER — jump over the beam!', 'info', 1.4);
        let dmgT = 0;
        this.tick = (dt, t) => {
          if (t < charge * T) {
            // aiming line
            this.yaw = dampAngle(this.yaw, base - side * arc, 6, dt);
            this.muzzle(from, 0);
            const a = base - side * arc;
            _d.set(Math.sin(a), 0, Math.cos(a));
            L.fx.beam(from, _v.copy(this.pos).addScaledVector(_d, 50).setY(0.8), col, 0.12, 0.05);
            if (Math.random() < 0.5) L.fx.burst(from, col, 2, 3, 0.25, 0.3, 0);
            return;
          }
          const k = clamp((t - charge * T) / (sweep * T), 0, 1);
          if (k >= 1) return;
          const a = base - side * arc + side * arc * 2 * k;
          this.yaw = a;
          _d.set(Math.sin(a), 0, Math.cos(a));
          const o = _w.set(this.pos.x, 1.0, this.pos.z);
          let len = L.world.raycast(o, _d, 70);
          len = Math.min(len, 70);
          this.muzzle(from, 0);
          const end = _v.copy(o).addScaledVector(_d, len);
          L.fx.beam(from, end, col, 1.1, 0.06);
          if (Math.random() < 0.7) L.fx.burst(end, col, 3, 8, 0.25, 0.35, 8);
          dmgT -= dt;
          if (dmgT <= 0) {
            dmgT = 0.12;
            L.beamDamageFriendly(o, _d, len, 1.3, this.dmg(9));
          }
        };
        return charge + sweep + 0.5;
      }

      case 'homing': {
        const n = 3 + this.phase * 2;
        this.setPose({ armL: [-2.0, 0, 1.0], armR: [-2.0, 0, -1.0] });
        for (let i = 0; i < n; i++)
          this.after(0.5 + i * 0.18, () => {
            const from = this.muzzle(new THREE.Vector3());
            const a = this.yaw + (i - (n - 1) / 2) * 0.45;
            this.fire(from, _d.set(Math.sin(a), 0.5, Math.cos(a)).normalize(), 13, 14, { kind: 'orb', size: 1.8, life: 6, turn: 1.4 });
            L.audio.sfx('missile', from);
          });
        return 0.5 + n * 0.18 + 1.0;
      }

      case 'spikes': {
        const lines = this.phase;
        const base = Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z);
        this.setPose({ armL: [-2.6, 0, 0.3], armR: [-2.6, 0, -0.3] });
        this.after(0.45, () => {
          this.setPose({ armL: [0.8, 0, 0.3], armR: [0.8, 0, -0.3], torso: [0.4, 0, 0] });
          L.shake(0.3, this.pos);
          L.audio.sfx('slam', this.pos);
          for (let l = 0; l < lines; l++) {
            const a = base + (l - (lines - 1) / 2) * 0.45;
            for (let i = 0; i < 13; i++) {
              const d = this.radius + 2 + i * 3.4;
              const x = this.pos.x + Math.sin(a) * d, z = this.pos.z + Math.cos(a) * d;
              this.after(i * 0.07, () => L.fx.telegraph(x, z, 2.4, 0.5, 0xff3020));
              this.after(i * 0.07 + 0.5, () => {
                L.areaDamageFriendly(_v.set(x, 0, z), 2.4, this.dmg(16), 6, false);
                L.fx.burst(_v.set(x, 0.5, z), col, 10, 12, 0.3, 0.45, 14, 1);
                L.fx.chunks(_v, 0x5a5048, 3, 9, 0.45);
              });
            }
          }
        });
        return 0.45 + 13 * 0.07 + 1.2;
      }

      case 'summon': {
        this.setPose({ armL: [-3.0, 0, 0.6], armR: [-3.0, 0, -0.6], head: [-0.6, 0, 0] });
        L.audio.sfx('roar', this.pos);
        L.fx.ring(this.pos, col, 2, 16, 0.6);
        this.after(0.7, () => this.summon(1 + this.phase));
        return 1.8;
      }

      case 'dive': {
        const s = this.pos.clone();
        const tgt = new THREE.Vector3(p.pos.x, 0, p.pos.z);
        if (tgt.length() > 40) tgt.setLength(40);
        L.fx.telegraph(tgt.x, tgt.z, 7, 1.3 * T);
        L.audio.sfx('charge', this.pos);
        this.after(0.3, () => {
          const t0 = this.clock;
          this.tick = () => {
            const k = clamp((this.clock - t0) / (1.0 * T), 0, 1);
            this.pos.lerpVectors(s, tgt, k * k);
          };
        });
        this.after(1.3, () => {
          this.tick = null;
          this.pos.copy(tgt);
          L.areaDamageFriendly(tgt, 7, this.dmg(26), 18, false);
          this.shockwave(tgt.x, tgt.z, 18, this.dmg(12), 18);
          L.fx.explosion(_v.copy(tgt).setY(1), 6, col);
          L.shake(0.8, tgt);
          L.audio.sfx('slam', tgt);
          this.exhaust(3.6, 'The Overseer is GROUNDED — attack the eye!');
        });
        return 1.4 + 0.5;
      }
    }
  }

  // =========================================================================== death
  private updateDeath(dt: number) {
    this.deathT += dt;
    this.boomT -= dt;
    const L = this.L;
    if (this.boomT <= 0 && this.deathT < 2.4) {
      this.boomT = 0.16;
      _v.set(rand(-1, 1) * this.radius, rand(0.2, 0.95) * this.height, rand(-1, 1) * this.radius).add(this.pos);
      L.fx.explosion(_v, rand(2.5, 4.5), Math.random() < 0.5 ? this.def.color : 0xffa040);
      L.audio.sfx('explosion', _v);
    }
    this.model.root.rotation.z = Math.sin(this.deathT * 30) * 0.02 * (1 + this.deathT);
    if (this.pos.y > 0) this.pos.y = Math.max(0, this.pos.y - dt * 6);
    this.model.root.position.copy(this.pos);
    this.model.root.position.y -= Math.max(0, this.deathT - 1.5) * 1.2;
    this.animate(dt);
    if (this.deathT >= 2.4 && !this.deathDone) {
      this.deathDone = true;
      _v.copy(this.pos).setY(this.height * 0.45);
      L.fx.explosion(_v, 12, 0xffffff);
      L.fx.explosion(_v, 9, this.def.color);
      L.fx.chunks(_v, 0x4a4a50, 50, 22, 0.9);
      L.fx.smoke(_v, 20, 3.5);
      L.shake(1);
      L.audio.sfx('explosionBig', this.pos);
      this.model.root.visible = false;
    }
  }

  /** True if the boss is facing roughly toward `yaw`. */
  facing(yaw: number) {
    return Math.abs(angleDiff(this.yaw, yaw)) < 0.6;
  }

  dispose() {
    this.model.dispose();
  }
}
