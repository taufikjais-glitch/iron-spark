import * as THREE from 'three';
import { angleDiff, clamp, damp, dampAngle } from '../core/math';
import { rand, randSign } from '../core/Rng';
import type { EnemyDef } from '../data/enemies';
import type { RobotModel } from '../render/ModelKit';
import type { Level } from '../world/Level';
import type { HitInfo, Hittable } from './types';

export type AIState = 'patrol' | 'chase' | 'flank' | 'attack' | 'retreat' | 'stagger' | 'dead';
type AtkPhase = 'windup' | 'strike' | 'recover';
type MiniMove = 'normal' | 'fan' | 'quake';

export interface EnemyOpts {
  hpMul: number;
  dmgMul: number;
  speedMul: number;
  aggression: number;
  elite?: boolean;
  champion?: boolean;
  mini?: boolean;
}

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _a = new THREE.Vector3();

/**
 * Dreadforge enemy with a finite-state AI:
 *   PATROL → (sees target) → CHASE ⇄ FLANK → ATTACK (windup/strike/recover) → CHASE
 *   low HP → RETREAT (once) · heavy hit → STAGGER · hp ≤ 0 → DEAD
 */
export class Enemy implements Hittable {
  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  yaw = 0;
  hp: number;
  maxHp: number;
  radius: number;
  height: number;
  alive = true;
  state: AIState = 'patrol';
  stateT = 0;
  hitColor = 0xffc040;
  /** Absorb shield granted by a Warden. */
  shieldHp = 0;
  readonly home = new THREE.Vector3();
  target: Hittable;
  /** True = this enemy prefers to hit the mission objective (beacon / convoy). */
  objectiveFocus = false;
  readonly dmg: number;
  readonly speed: number;
  readonly aggression: number;
  readonly elite: boolean;
  readonly mini: boolean;
  miniPhase = 1;
  private atkPhase: AtkPhase = 'windup';
  private atkT = 0;
  private atkCd: number;
  private wander = new THREE.Vector3();
  private flankSide = 1;
  private think = 0;
  private stun = 0;
  private retreated = false;
  private stuckT = 0;
  private detour = 0;
  private detourT = 0;
  private hitOnce = false;
  private aimDir = new THREE.Vector3();
  private beamA = 0;
  private lastYaw = 0;
  private beamTick = 0;
  private miniMove: MiniMove = 'normal';
  private miniCount = 0;
  private animT = Math.random() * 10;
  cloak = 0;
  ramCd = 0;

  constructor(readonly def: EnemyDef, readonly model: RobotModel, o: EnemyOpts, target: Hittable) {
    const mini = !!o.mini;
    this.mini = mini;
    this.elite = !!o.elite || !!o.champion;
    const sc = (mini ? 2.3 : this.elite ? 1.12 : 1) * def.scale;
    model.inner.scale.setScalar(sc);
    this.radius = def.radius * sc;
    this.height = def.height * sc;
    this.maxHp = this.hp = Math.round(def.hp * o.hpMul * (mini ? 14 : 1) * (this.elite ? 1.6 : 1));
    this.dmg = def.dmg * o.dmgMul * (mini ? 1.4 : 1);
    this.speed = def.speed * o.speedMul * (this.elite ? 1.3 : 1) * (mini ? 0.9 : 1);
    this.aggression = clamp(o.aggression + (this.elite ? 0.15 : 0), 0, 1);
    this.atkCd = rand(0.5, 1.5);
    this.target = target;
    model.resetPose();
    model.setOpacity(1);
    model.setTint(0xffaa00, this.elite ? 0.22 : 0);
    if (o.champion) this.shieldHp = this.maxHp * 0.5;
    this.flankSide = randSign();
  }

  get untargetable() {
    return this.cloak > 0.7;
  }

  place(x: number, z: number) {
    this.pos.set(x, this.def.flying, z);
    this.home.set(x, 0, z);
    this.wander.set(x, 0, z);
    this.model.root.position.copy(this.pos);
  }

  alert() {
    if (this.state === 'patrol') this.setState('chase');
  }

  private setState(s: AIState) {
    this.state = s;
    this.stateT = 0;
  }

  takeHit(h: HitInfo): number {
    if (!this.alive) return 0;
    let dmg = h.dmg;
    // Brute frontal shield
    if (this.def.frontShield > 0 && h.kind !== 'explosion' && h.kind !== 'special') {
      const ang = Math.atan2(h.from.x - this.pos.x, h.from.z - this.pos.z);
      if (Math.abs(angleDiff(this.yaw, ang)) < 1.05 && this.stun <= 0) {
        dmg *= 1 - this.def.frontShield;
        this.hitColor = 0xb04dff;
      } else this.hitColor = 0xffc040;
    }
    if (this.shieldHp > 0) {
      const ab = Math.min(this.shieldHp, dmg);
      this.shieldHp -= ab;
      dmg -= ab;
      if (this.shieldHp <= 0) this.model.setTint(0xffaa00, this.elite ? 0.22 : 0);
    }
    this.hp -= dmg;
    this.model.flash(0.08);
    this.cloak = 0;
    if (this.state === 'patrol') this.setState('chase');
    // knockback scaled by mass
    const mass = this.mini ? 6 : Math.max(1, this.radius * 1.1);
    if (h.knock) {
      _v.set(this.pos.x - h.from.x, 0, this.pos.z - h.from.z).normalize();
      this.vel.addScaledVector(_v, h.knock / mass);
    }
    if (h.launch && !this.mini && this.def.flying === 0) this.vel.y = h.launch / Math.sqrt(mass);
    const heavy = (h.stun ?? 0) > 0 || dmg > this.maxHp * 0.3;
    if (heavy && !this.mini && this.state !== 'dead') {
      this.stun = Math.max(this.stun, h.stun ?? 0.35);
      this.setState('stagger');
    }
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      this.setState('dead');
    }
    return dmg;
  }

  update(dt: number, level: Level) {
    if (!this.alive) return;
    this.stateT += dt;
    this.think -= dt;
    this.animT += dt;
    if (this.atkCd > 0) this.atkCd -= dt;
    if (this.ramCd > 0) this.ramCd -= dt;
    const tgt = level.chooseTarget(this);
    this.target = tgt;
    const dx = tgt.pos.x - this.pos.x, dz = tgt.pos.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    const toYaw = Math.atan2(dx, dz);
    let moveX = 0, moveZ = 0, moveSpeed = this.speed;
    let faceYaw = this.yaw;

    // mini-boss phase 2
    if (this.mini && this.miniPhase === 1 && this.hp < this.maxHp * 0.5) {
      this.miniPhase = 2;
      level.onMiniPhase(this);
    }

    switch (this.state) {
      case 'patrol': {
        moveSpeed *= 0.4;
        if (this.pos.distanceToSquared(this.wander) < 4 || this.stateT > 6) {
          this.wander.set(this.home.x + rand(-12, 12), 0, this.home.z + rand(-12, 12));
          this.stateT = 0;
        }
        _v.set(this.wander.x - this.pos.x, 0, this.wander.z - this.pos.z).normalize();
        moveX = _v.x;
        moveZ = _v.z;
        faceYaw = Math.atan2(moveX, moveZ);
        if (this.think <= 0) {
          this.think = 0.4;
          if (dist < this.def.aggroRange && level.world.los(this.pos.x, this.pos.z, tgt.pos.x, tgt.pos.z)) {
            this.setState('chase');
            level.alertNear(this, 18);
          } else if (level.forceAggro) this.setState('chase');
        }
        break;
      }
      case 'chase': {
        const ranged = this.def.preferRange > 5;
        faceYaw = toYaw;
        if (dist > this.def.preferRange) {
          moveX = dx / dist;
          moveZ = dz / dist;
        } else if (ranged && dist < this.def.preferRange * 0.6) {
          // kite away
          moveX = -dx / dist;
          moveZ = -dz / dist;
          moveSpeed *= 0.7;
        }
        if (this.think <= 0) {
          this.think = rand(0.25, 0.5);
          const canSee = !ranged || level.world.los(this.pos.x, this.pos.z, tgt.pos.x, tgt.pos.z, 2);
          if (this.atkCd <= 0 && dist < this.def.attackRange && canSee) this.startAttack(level);
          else if (!this.retreated && this.hp < this.maxHp * 0.3 && Math.random() > this.aggression && !this.mini) {
            this.retreated = true;
            this.setState('retreat');
          } else if (dist < 22 && dist > this.def.preferRange + 2 && Math.random() < this.aggression * 0.35 && this.def.type !== 'swarm') {
            this.flankSide = randSign();
            this.setState('flank');
          }
        }
        if (this.def.type === 'stalker') this.cloak = damp(this.cloak, dist > 6 ? 0.92 : 0, 3, dt);
        break;
      }
      case 'flank': {
        // circle to the side of the target at preferred range, then strike
        const r = Math.max(this.def.preferRange, 6);
        const a = Math.atan2(this.pos.x - tgt.pos.x, this.pos.z - tgt.pos.z) + this.flankSide * 1.2;
        _v.set(tgt.pos.x + Math.sin(a) * r - this.pos.x, 0, tgt.pos.z + Math.cos(a) * r - this.pos.z);
        const l = _v.length();
        if (l > 0.5) {
          moveX = _v.x / l;
          moveZ = _v.z / l;
        }
        moveSpeed *= 1.25;
        faceYaw = Math.atan2(moveX, moveZ);
        if (this.stateT > 1.8 || l < 1.5) {
          if (this.atkCd <= 0 && dist < this.def.attackRange + 2) this.startAttack(level);
          else this.setState('chase');
        }
        break;
      }
      case 'retreat': {
        moveX = -dx / (dist || 1);
        moveZ = -dz / (dist || 1);
        moveSpeed *= 1.15;
        faceYaw = Math.atan2(moveX, moveZ);
        if (this.stateT > 2.4) this.setState('chase');
        break;
      }
      case 'stagger': {
        this.stun -= dt;
        if (this.stun <= 0) this.setState('chase');
        break;
      }
      case 'attack': {
        faceYaw = this.updateAttack(dt, level, tgt, dist, toYaw);
        break;
      }
    }

    // ---- locomotion with stuck detection and simple detours
    if (this.detourT > 0) {
      this.detourT -= dt;
      const c = Math.cos(this.detour), s = Math.sin(this.detour);
      const mx = moveX * c - moveZ * s, mz = moveX * s + moveZ * c;
      moveX = mx;
      moveZ = mz;
    }
    const tx = moveX * moveSpeed, tz = moveZ * moveSpeed;
    const accel = this.state === 'stagger' ? 2 : 8;
    this.vel.x = damp(this.vel.x, tx, accel, dt);
    this.vel.z = damp(this.vel.z, tz, accel, dt);
    const fly = this.def.flying * (this.mini ? 1.5 : 1);
    if (fly > 0) {
      const wantY = fly + Math.sin(this.animT * 2.3) * 0.4;
      this.vel.y = damp(this.vel.y, (wantY - this.pos.y) * 4, 6, dt);
    } else this.vel.y -= 30 * dt;
    const bx = this.pos.x, bz = this.pos.z;
    this.pos.addScaledVector(this.vel, dt);
    if (fly === 0 && this.pos.y < 0) {
      this.pos.y = 0;
      this.vel.y = 0;
    }
    if (level.world.collide(this.pos, this.radius)) {
      const moved = Math.hypot(this.pos.x - bx, this.pos.z - bz);
      if (moveSpeed > 0.5 && (moveX || moveZ) && moved < moveSpeed * dt * 0.35) this.stuckT += dt;
      if (this.stuckT > 0.35) {
        this.stuckT = 0;
        this.detour = randSign() * rand(1.1, 1.7);
        this.detourT = 0.9;
      }
    } else this.stuckT = Math.max(0, this.stuckT - dt);
    this.yaw = dampAngle(this.yaw, faceYaw, this.state === 'attack' ? 6 : 8, dt);
    this.animate(dt);
    this.model.root.position.copy(this.pos);
    this.model.root.rotation.y = this.yaw;
    this.model.setOpacity(1 - this.cloak);
    this.model.update(dt);
  }

  // ------------------------------------------------------------------ attacks
  private startAttack(level: Level) {
    this.setState('attack');
    this.atkPhase = 'windup';
    this.atkT = 0;
    this.hitOnce = false;
    this.cloak = 0;
    this.miniMove = 'normal';
    if (this.mini) {
      this.miniCount++;
      if (this.miniCount % 3 === 0) this.miniMove = 'fan';
      else if (this.miniCount % 3 === 2 && this.def.flying === 0) this.miniMove = 'quake';
    }
    if (this.def.attack === 'beam') this.beamA = -0.7;
    level.onEnemyWindup(this);
  }

  private windupTime() {
    if (this.miniMove !== 'normal') return 0.9;
    const base: Record<string, number> = { melee: 0.5, slash: 0.3, snipe: 1.3, bolts: 0.3, slam: 0.85, mortar: 0.6, support: 0.8, beam: 1.0 };
    return (base[this.def.attack] ?? 0.5) * (this.elite ? 0.8 : 1) * (1.15 - this.aggression * 0.3);
  }

  private updateAttack(dt: number, level: Level, tgt: Hittable, dist: number, toYaw: number): number {
    this.atkT += dt;
    const fx = level.fx;
    let face = toYaw;
    const muzzle = _a.set(this.pos.x + Math.sin(this.yaw) * this.radius, this.pos.y + this.height * 0.62, this.pos.z + Math.cos(this.yaw) * this.radius);
    const kind = this.miniMove === 'normal' ? this.def.attack : this.miniMove;

    if (this.atkPhase === 'windup') {
      // telegraphs
      if (kind === 'snipe') {
        if (this.atkT < this.windupTime() - 0.3) this.aimDir.set(tgt.pos.x, tgt.pos.y + tgt.height * 0.5, tgt.pos.z);
        fx.beam(muzzle, this.aimDir, 0xff2030, 0.05, 0.04);
        face = Math.atan2(this.aimDir.x - this.pos.x, this.aimDir.z - this.pos.z);
      } else if (kind === 'beam') {
        _w.set(Math.sin(toYaw + this.beamA), 0, Math.cos(toYaw + this.beamA));
        fx.beam(muzzle, _v.copy(muzzle).addScaledVector(_w, 22), 0xff3040, 0.06, 0.04);
      } else if (kind === 'quake' && this.atkT < dt * 1.5) {
        fx.telegraph(this.pos.x, this.pos.z, 9, this.windupTime(), 0xff4020);
      }
      if (this.atkT >= this.windupTime()) {
        this.atkPhase = 'strike';
        this.atkT = 0;
        this.strikeStart(level, tgt, muzzle, kind, dist);
      }
    } else if (this.atkPhase === 'strike') {
      const dur = this.strikeTime(kind);
      this.strikeUpdate(dt, level, tgt, muzzle, kind, toYaw);
      if (kind === 'beam') face = this.yaw;
      if (this.atkT >= dur) {
        this.atkPhase = 'recover';
        this.atkT = 0;
      }
    } else {
      face = this.yaw;
      if (this.atkT >= (this.def.attack === 'slam' ? 0.8 : 0.45)) {
        this.atkCd = this.def.attackCd * (1.3 - this.aggression * 0.6) * (this.elite ? 0.75 : 1) * (this.mini && this.miniPhase === 2 ? 0.7 : 1) * rand(0.8, 1.2);
        this.setState('chase');
      }
    }
    return face;
  }

  private strikeTime(kind: string) {
    switch (kind) {
      case 'melee':
        return 0.28;
      case 'slash':
        return 0.4;
      case 'bolts':
        return 0.4;
      case 'beam':
        return 1.6;
      default:
        return 0.1;
    }
  }

  private strikeStart(level: Level, tgt: Hittable, muzzle: THREE.Vector3, kind: string, dist: number) {
    const fx = level.fx;
    const team = 'enemy' as const;
    switch (kind) {
      case 'melee':
      case 'slash':
        _v.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
        this.vel.addScaledVector(_v, kind === 'slash' ? 12 : 13);
        level.audio?.sfx('whoosh');
        break;
      case 'snipe': {
        _v.subVectors(this.aimDir, muzzle).normalize().multiplyScalar(95);
        level.projectiles.spawn({ pos: muzzle, vel: _v, dmg: this.dmg, team, size: 1.3, color: 0xff2030, knock: 6 });
        fx.flash(muzzle, 0xff3040, 0.2, 0.8, 0.12);
        level.audio?.sfx('snipe', muzzle);
        break;
      }
      case 'slam':
      case 'quake': {
        const r = kind === 'quake' ? 9 : 5.5 * (this.mini ? 1.6 : 1);
        _v.set(this.pos.x + Math.sin(this.yaw) * this.radius, 0.1, this.pos.z + Math.cos(this.yaw) * this.radius);
        if (kind === 'quake') _v.set(this.pos.x, 0.1, this.pos.z);
        fx.ring(_v, 0xff6030, 0.5, r, 0.4);
        fx.burst(_v, 0xffa050, 20, 12, 0.25, 0.5);
        fx.chunks(_v, 0x5a4a3a, 6, 8);
        level.shake(0.35, _v);
        level.audio?.sfx('slam', _v);
        level.areaDamageFriendly(_v, r, this.dmg * (kind === 'quake' ? 1.2 : 1), 10, true);
        break;
      }
      case 'mortar': {
        const shots = this.elite || this.mini ? 3 : 1;
        for (let i = 0; i < shots; i++) {
          const tv = level.targetVelocity(tgt);
          const tx = tgt.pos.x + tv.x * 1.2 + (i ? rand(-5, 5) : 0), tz = tgt.pos.z + tv.z * 1.2 + (i ? rand(-5, 5) : 0);
          fx.telegraph(tx, tz, 3.5, 1.4, 0xff8020);
          level.projectiles.lob(muzzle, tx, tz, 1.4, 25, { dmg: this.dmg, team, splash: 3.5, color: 0xffa020, size: 2, knock: 8 });
        }
        level.audio?.sfx('mortar', muzzle);
        break;
      }
      case 'support': {
        let n = 0;
        for (const e of level.enemies) {
          if (n >= 3 || e === this || !e.alive || e.shieldHp > 0) continue;
          if (e.pos.distanceToSquared(this.pos) > 18 * 18) continue;
          e.shieldHp = e.maxHp * 0.35;
          e.model.setTint(0x30ffc0, 0.35);
          fx.beam(_w.copy(this.pos).setY(this.pos.y + 2), _v.copy(e.pos).setY(e.pos.y + e.height * 0.6), 0x40ffc0, 0.2, 0.4);
          n++;
        }
        _v.set(tgt.pos.x - muzzle.x, 0, tgt.pos.z - muzzle.z).normalize().multiplyScalar(14);
        level.projectiles.spawn({ pos: muzzle, vel: _v, dmg: this.dmg, team, kind: 'orb', size: 1.4, color: 0x40ffc0, turn: 1.5, target: tgt, life: 4 });
        level.audio?.sfx('shield', this.pos);
        break;
      }
      case 'fan': {
        const n = this.miniPhase === 2 ? 13 : 9;
        const base = Math.atan2(tgt.pos.x - this.pos.x, tgt.pos.z - this.pos.z);
        for (let i = 0; i < n; i++) {
          const a = base + (i - (n - 1) / 2) * 0.14;
          _v.set(Math.sin(a), 0, Math.cos(a)).multiplyScalar(26);
          level.projectiles.spawn({ pos: muzzle, vel: _v, dmg: this.dmg * 0.6, team, kind: 'orb', size: 1.2 });
        }
        level.audio?.sfx('enemyShot', muzzle);
        break;
      }
    }
    void dist;
  }

  private strikeUpdate(dt: number, level: Level, tgt: Hittable, muzzle: THREE.Vector3, kind: string, toYaw: number) {
    const team = 'enemy' as const;
    if (kind === 'melee' || kind === 'slash') {
      const windows = kind === 'slash' ? [0.05, 0.22] : [0.08];
      for (let i = 0; i < windows.length; i++) {
        const t0 = windows[i];
        if (this.atkT >= t0 && this.atkT - dt < t0) this.hitOnce = false;
      }
      if (!this.hitOnce) {
        const reach = this.def.attackRange * (this.mini ? 1.8 : 1) + tgt.radius;
        const d = Math.hypot(tgt.pos.x - this.pos.x, tgt.pos.z - this.pos.z);
        const ang = Math.abs(angleDiff(this.yaw, Math.atan2(tgt.pos.x - this.pos.x, tgt.pos.z - this.pos.z)));
        if (d < reach && ang < 1.2 && Math.abs(tgt.pos.y - this.pos.y) < 2.5) {
          this.hitOnce = true;
          level.hit(tgt, { dmg: this.dmg * (kind === 'slash' ? 0.6 : 1), from: this.pos, kind: 'melee', knock: 8 }, _w.copy(tgt.pos).setY(tgt.pos.y + 1.5));
        }
      }
    } else if (kind === 'bolts') {
      const shots = this.mini ? 6 : 3;
      const iv = 0.4 / shots;
      const k = Math.floor(this.atkT / iv), kPrev = Math.floor((this.atkT - dt) / iv);
      if (k !== kPrev && k < shots) {
        _v.set(tgt.pos.x - muzzle.x + rand(-1, 1), tgt.pos.y + 1.2 - muzzle.y, tgt.pos.z - muzzle.z + rand(-1, 1)).normalize().multiplyScalar(40);
        level.projectiles.spawn({ pos: muzzle, vel: _v, dmg: this.dmg, team, size: 0.8, color: 0xc060ff });
        level.audio?.sfx('enemyShot', muzzle);
      }
    } else if (kind === 'beam') {
      this.beamA += dt * (1.4 / 1.6);
      const a = toYaw + this.beamA;
      this.yaw = a;
      _w.set(Math.sin(a), 0, Math.cos(a));
      const len = level.world.raycast(muzzle, _w, 24);
      _v.copy(muzzle).addScaledVector(_w, len);
      level.fx.beam(muzzle, _v, 0xff3040, 0.55, 0.05);
      if (Math.random() < 0.5) level.fx.burst(_v, 0xff6040, 2, 5, 0.2, 0.3);
      this.beamTick -= dt;
      if (this.beamTick <= 0) {
        this.beamTick = 0.12;
        level.beamDamageFriendly(muzzle, _w, len, 1.3, this.dmg);
      }
    }
  }

  private animate(dt: number) {
    const m = this.model;
    const sp = Math.hypot(this.vel.x, this.vel.z);
    const legged = this.def.flying === 0 && this.def.type !== 'grunt';
    if (this.def.type === 'grunt' || this.def.type === 'swarm' || this.def.type === 'warden') {
      m.inner.position.y = (this.def.type === 'grunt' ? 0.35 : 0) + Math.sin(this.animT * 3) * 0.15;
      m.ch.torso.x = damp(m.ch.torso.x, clamp(sp * 0.03, 0, 0.35), 6, dt);
      if (this.def.type === 'warden') m.ch.head.y += dt * (this.state === 'attack' ? 6 : 1.5);
    }
    if (this.def.type === 'raider') {
      // bank into turns, nose down when diving in to strafe
      const turn = clamp(-(this.yaw - this.lastYaw) / Math.max(dt, 1e-3) * 0.25, -0.9, 0.9);
      m.ch.torso.z = damp(m.ch.torso.z, turn, 5, dt);
      m.ch.torso.x = damp(m.ch.torso.x, this.state === 'attack' ? 0.25 : clamp(sp * 0.015, 0, 0.2), 5, dt);
      m.inner.position.y = Math.sin(this.animT * 2.1) * 0.2;
    }
    this.lastYaw = this.yaw;
    if (legged) {
      const amp = clamp(sp / 6, 0, 1);
      const ph = this.animT * (3 + sp * 0.8);
      m.ch.legL.x = Math.sin(ph) * 0.7 * amp;
      m.ch.legR.x = -Math.sin(ph) * 0.7 * amp;
      m.bob = Math.abs(Math.cos(ph)) * 0.08 * amp;
    }
    // arm poses by state
    let aL = -Math.sin(this.animT * 4) * 0.2 * clamp(sp / 6, 0, 1), aR = -aL;
    let zL = 0, zR = 0;
    if (this.state === 'attack') {
      const k = this.def.attack;
      if (this.atkPhase === 'windup') {
        if (k === 'slam') aL = aR = -2.6;
        else if (k === 'snipe') aR = -1.55;
        else if (k === 'melee' || k === 'slash') (aL = aR = 0.6), (zL = 0.4), (zR = -0.4);
        else aL = aR = -1.2;
      } else if (this.atkPhase === 'strike') {
        if (k === 'slam') aL = aR = -0.3;
        else if (k === 'snipe') aR = -1.55;
        else if (k === 'melee' || k === 'slash') (aL = aR = -1.5), (zL = -0.3), (zR = 0.3);
        else aL = aR = -1.4;
      }
    } else if (this.state === 'stagger') {
      aL = aR = -0.8;
      zL = 0.6;
      zR = -0.6;
    }
    if (this.def.type === 'sniper' && this.state !== 'patrol') aR = -1.4;
    m.ch.armL.x = damp(m.ch.armL.x, aL, 14, dt);
    m.ch.armR.x = damp(m.ch.armR.x, aR, 14, dt);
    m.ch.armL.z = damp(m.ch.armL.z, zL, 14, dt);
    m.ch.armR.z = damp(m.ch.armR.z, zR, 14, dt);
    if (this.state === 'stagger') m.inner.rotation.x = -0.2;
    else m.inner.rotation.x = 0;
  }
}
