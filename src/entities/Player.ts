import * as THREE from 'three';
import { clamp, damp, dampAngle, TAU } from '../core/math';
import type { Input } from '../core/Input';
import type { HeroDef } from '../data/heroes';
import { RobotModel } from '../render/ModelKit';
import type { Level } from '../world/Level';

export const TRANSFORM_TIME = 0.6;
const GRAVITY = 30;

export interface PlayerStats {
  hpMul: number;
  dmgMul: number;
  meleeMul: number;
  rangedMul: number;
  speedMul: number;
  vehicleMul: number;
  energyMul: number;
  regenMul: number;
  armor: number;
  crit: number;
  lifesteal: number;
  /** Skill cooldown multiplier (lower = faster). */
  cdMul: number;
  dodgeMul: number;
  xpMul: number;
  radarMul: number;
  combo4: boolean;
  aerial: boolean;
  spin: boolean;
  rank: number;
}

/** The player-controlled hero: robot mode (fight) and vehicle mode (travel / ram). */
export class Player {
  readonly model: RobotModel;
  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  yaw = 0;
  readonly radius: number;
  mode: 'robot' | 'vehicle' = 'robot';
  /** 0..TRANSFORM_TIME while transforming. */
  transformT = 0;
  onGround = true;
  vSpeed = 0;
  steer = 0;
  maxHp: number;
  hp: number;
  maxEnergy: number;
  energy: number;
  invuln = 0;
  dead = false;
  private dodgeT = 0;
  private forceT = 0;
  private forceV = new THREE.Vector2();
  private dodgeCd = 0;
  private dodgeDir = new THREE.Vector3();
  private phase = 0;
  private lavaTick = 0;
  /** Seconds of damage-taken flash for HUD vignette. */
  hurtT = 0;
  readonly aim = new THREE.Vector3(0, 0, 1);
  /** Active-skill cooldowns (seconds left) and their full lengths. */
  readonly cd: [number, number] = [0, 0];
  readonly cdMax: [number, number] = [1, 1];
  /** Overshield HP / seconds left. */
  shieldHp = 0;
  shieldMax = 0;
  shieldT = 0;
  /** Aura: damage reduction while auraT > 0. */
  auraT = 0;
  auraDr = 0;
  /** Cloak: enemies lose track while cloakT > 0. */
  cloakT = 0;
  private idleT = 0;
  private _f = new THREE.Vector3();
  private _n = new THREE.Vector3();

  constructor(readonly hero: HeroDef, readonly stats: PlayerStats, skin = 0) {
    this.model = new RobotModel(hero.model((hero.skins[skin] ?? hero.skins[0]).pal), hero.scale);
    this.radius = 0.9 * hero.scale;
    this.maxHp = Math.round(hero.hp * stats.hpMul);
    this.hp = this.maxHp;
    this.maxEnergy = Math.round(100 * stats.energyMul);
    this.energy = this.maxEnergy * 0.5;
  }

  get isVehicle() {
    return this.mode === 'vehicle';
  }
  get flying() {
    return this.mode === 'vehicle' && this.hero.flies;
  }
  get transforming() {
    return this.transformT > 0;
  }
  get dodging() {
    return this.dodgeT > 0;
  }
  get speed() {
    return Math.hypot(this.vel.x, this.vel.z);
  }
  forward(out: THREE.Vector3) {
    return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  /** Override horizontal velocity for t seconds (specials). */
  force(vx: number, vz: number, t: number) {
    this.forceV.set(vx, vz);
    this.forceT = Math.max(this.forceT, t);
  }

  spawn(x: number, z: number, yaw: number) {
    this.pos.set(x, 0, z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.mode = 'robot';
    this.model.morph = 0;
    this.transformT = 0;
    this.model.root.position.copy(this.pos);
  }

  toggleTransform(level: Level) {
    if (this.transforming || this.dodging || this.dead) return;
    this.mode = this.mode === 'robot' ? 'vehicle' : 'robot';
    this.transformT = TRANSFORM_TIME;
    this.invuln = Math.max(this.invuln, 0.35);
    if (this.mode === 'vehicle') {
      this.vSpeed = Math.max(0, this.vel.x * Math.sin(this.yaw) + this.vel.z * Math.cos(this.yaw));
      if (this.hero.flies && this.pos.y < 2) this.vel.y = 8;
    }
    level.onTransform(this);
  }

  update(dt: number, input: Input, level: Level) {
    const camYaw = level.rig.yaw;
    const run = input.isHeld('run');
    if (this.invuln > 0) this.invuln -= dt;
    if (this.hurtT > 0) this.hurtT -= dt;
    if (this.dodgeCd > 0) this.dodgeCd -= dt;
    for (let i = 0; i < 2; i++) if (this.cd[i] > 0) this.cd[i] = Math.max(0, this.cd[i] - dt);
    if (this.shieldT > 0) {
      this.shieldT -= dt;
      if (this.shieldT <= 0) this.shieldHp = 0;
    }
    if (this.auraT > 0) this.auraT -= dt;
    if (this.cloakT > 0) {
      this.cloakT -= dt;
      this.model.setOpacity(this.cloakT > 0 ? 0.28 : 1);
    }

    // ---- transform
    if (input.consume('transform')) this.toggleTransform(level);
    if (this.transformT > 0) this.transformT = Math.max(0, this.transformT - dt);
    const target = this.mode === 'vehicle' ? 1 : 0;
    const k = 1 - this.transformT / TRANSFORM_TIME;
    this.model.morph = this.transformT > 0 ? (target ? k : 1 - k) : target;

    // camera-relative wish direction
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
    const wx = fx * input.moveY + -fz * input.moveX;
    const wz = fz * input.moveY + fx * input.moveX;
    const wishLen = Math.hypot(wx, wz);

    if (this.dead) {
      this.vel.x = damp(this.vel.x, 0, 4, dt);
      this.vel.z = damp(this.vel.z, 0, 4, dt);
    } else if (this.mode === 'robot') {
      this.updateRobot(dt, input, level, wx, wz, wishLen, run);
    } else if (this.hero.flies) {
      this.updateFlying(dt, input, level, wx, wz, wishLen, run);
    } else {
      this.updateVehicle(dt, input, level, wx, wz, wishLen, run);
    }

    // ---- integrate + collide
    const g = GRAVITY * level.world.biome.gravity;
    if (!this.flying) this.vel.y -= g * dt;
    this.pos.addScaledVector(this.vel, dt);
    const ground = level.world.groundAt(this.pos.x, this.pos.z, this.pos.y, this.radius);
    if (this.pos.y <= ground) {
      if (!this.onGround && this.vel.y < -14) level.onHardLanding(this);
      this.pos.y = ground;
      if (this.vel.y < 0) this.vel.y = 0;
      this.onGround = true;
    } else this.onGround = this.pos.y - ground < 0.05;
    if (level.world.collide(this.pos, this.radius, this._n)) {
      // remove velocity into the wall
      const into = this.vel.x * this._n.x + this.vel.z * this._n.z;
      if (into < 0) {
        if (this.mode === 'vehicle' && !this.flying && Math.abs(this.vSpeed) > 14) level.onVehicleCrash(this, Math.abs(this.vSpeed));
        this.vel.x -= into * this._n.x;
        this.vel.z -= into * this._n.z;
        if (this.mode === 'vehicle') this.vSpeed *= 0.55;
      }
    }

    // ---- hazards
    if (!this.flying && this.onGround && level.world.inLava(this.pos.x, this.pos.z)) {
      this.lavaTick -= dt;
      if (this.lavaTick <= 0) {
        this.lavaTick = 0.25;
        level.damagePlayer(7, null, true);
      }
    }

    // ---- energy regen
    this.energy = Math.min(this.maxEnergy, this.energy + 5 * this.stats.regenMul * dt);

    this.animate(dt);
    this.model.root.position.copy(this.pos);
    this.model.root.rotation.y = this.yaw;
  }

  private updateRobot(dt: number, input: Input, level: Level, wx: number, wz: number, wishLen: number, run: boolean) {
    const combat = level.combat;
    const slow = combat ? combat.moveSlow() : 1;
    const sp = (run ? this.hero.run : this.hero.walk) * this.stats.speedMul * slow * (this.transforming ? 0.4 : 1);
    if (this.forceT > 0) {
      this.forceT -= dt;
      this.vel.x = this.forceV.x;
      this.vel.z = this.forceV.y;
    } else if (this.dodgeT > 0) {
      this.dodgeT -= dt;
      this.vel.x = this.dodgeDir.x * 18;
      this.vel.z = this.dodgeDir.z * 18;
    } else {
      const accel = this.onGround ? 14 : 5;
      this.vel.x = damp(this.vel.x, (wishLen > 0.05 ? wx : 0) * sp, accel, dt);
      this.vel.z = damp(this.vel.z, (wishLen > 0.05 ? wz : 0) * sp, accel, dt);
      const aiming = combat?.isAiming() ?? false;
      if (aiming) this.yaw = dampAngle(this.yaw, Math.atan2(this.aim.x, this.aim.z), 18, dt);
      else if (wishLen > 0.1) this.yaw = dampAngle(this.yaw, Math.atan2(wx, wz), 12, dt);
    }
    if (input.consume('jump') && this.onGround && !this.transforming) {
      this.vel.y = this.hero.jump;
      this.onGround = false;
      level.onJump(this);
    }
    if (input.consume('dodge') && this.dodgeCd <= 0 && !this.transforming) {
      this.dodgeT = 0.42;
      this.dodgeCd = 0.7 * this.stats.dodgeMul;
      this.invuln = Math.max(this.invuln, 0.34);
      if (wishLen > 0.1) this.dodgeDir.set(wx / wishLen, 0, wz / wishLen);
      else this.forward(this.dodgeDir);
      this.yaw = Math.atan2(this.dodgeDir.x, this.dodgeDir.z);
      level.onDodge(this);
    }
  }

  private updateVehicle(dt: number, input: Input, level: Level, wx: number, wz: number, wishLen: number, run: boolean) {
    const maxS = this.hero.vehicleSpeed * this.stats.vehicleMul * (run ? 1.25 : 1);
    let throttle = input.moveY;
    let steer = input.moveX;
    if (input.isTouch && wishLen > 0.1) {
      // camera-relative driving for the joystick: steer toward the stick direction
      const want = Math.atan2(wx, wz);
      const diff = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
      steer = clamp(-diff * 2, -1, 1);
      throttle = wishLen * (Math.abs(diff) > 2.4 ? 0.3 : 1);
    }
    if (this.transforming) throttle *= 0.3;
    if (throttle > 0.05) this.vSpeed = Math.min(maxS, this.vSpeed + 30 * throttle * dt);
    else if (throttle < -0.05) {
      if (this.vSpeed > 0) this.vSpeed = Math.max(0, this.vSpeed + 55 * throttle * dt);
      else this.vSpeed = Math.max(-maxS * 0.35, this.vSpeed + 20 * throttle * dt);
    } else this.vSpeed = damp(this.vSpeed, 0, 1.2, dt);
    if (this.vSpeed > maxS) this.vSpeed = damp(this.vSpeed, maxS, 2, dt);
    const grip = clamp(Math.abs(this.vSpeed) / 8, 0, 1);
    this.steer = damp(this.steer, steer, 10, dt);
    this.yaw -= this.steer * 2.3 * grip * Math.sign(this.vSpeed || 1) * dt;
    this.forward(this._f);
    // slight drift: blend velocity toward heading
    const blend = 1 - Math.exp(-8 * dt);
    this.vel.x += (this._f.x * this.vSpeed - this.vel.x) * blend;
    this.vel.z += (this._f.z * this.vSpeed - this.vel.z) * blend;
    if (input.consume('jump') && this.onGround) {
      this.vel.y = 9;
      level.onJump(this);
    }
    input.consume('dodge');
  }

  private updateFlying(dt: number, input: Input, level: Level, wx: number, wz: number, wishLen: number, run: boolean) {
    const maxS = this.hero.vehicleSpeed * this.stats.vehicleMul * (run ? 1.3 : 1);
    let throttle = input.moveY, steer = input.moveX;
    if (input.isTouch && wishLen > 0.1) {
      const want = Math.atan2(wx, wz);
      const diff = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
      steer = clamp(-diff * 2, -1, 1);
      throttle = wishLen;
    }
    if (throttle > 0.05) this.vSpeed = Math.min(maxS, this.vSpeed + 26 * throttle * dt);
    else if (throttle < -0.05) this.vSpeed = Math.max(-6, this.vSpeed + 30 * throttle * dt);
    else this.vSpeed = damp(this.vSpeed, 0, 0.8, dt);
    this.steer = damp(this.steer, steer, 6, dt);
    this.yaw -= this.steer * 2.0 * dt;
    this.forward(this._f);
    this.vel.x = this._f.x * this.vSpeed;
    this.vel.z = this._f.z * this.vSpeed;
    let climb = 0;
    if (input.isHeld('up')) climb += 1;
    if (input.isHeld('down')) climb -= 1;
    const minAlt = level.world.groundAt(this.pos.x, this.pos.z, 999, this.radius) + 1.2;
    if (this.pos.y < 3 && climb === 0) climb = 0.6; // keep a hover altitude
    this.vel.y = damp(this.vel.y, climb * 12, 5, dt);
    if (this.pos.y > 32 && this.vel.y > 0) this.vel.y = 0;
    if (this.pos.y < minAlt) this.pos.y = damp(this.pos.y, minAlt, 10, dt);
    input.consume('jump');
    input.consume('dodge');
  }

  private animate(dt: number) {
    const m = this.model;
    const sp = this.speed;
    const robotK = 1 - m.morph;
    m.inner.rotation.set(0, 0, 0);
    m.inner.position.set(0, 0, 0);
    if (robotK > 0.01 && !this.dead) {
      if (this.dodgeT > 0) {
        // forward roll around the body centre
        const t = 1 - this.dodgeT / 0.42;
        const a = t * TAU;
        const c = 1.3 * this.hero.scale;
        m.inner.rotation.x = a;
        m.inner.position.set(0, c - c * Math.cos(a), -c * Math.sin(a));
        m.ch.legL.set(-1.2, 0, 0);
        m.ch.legR.set(-1.2, 0, 0);
        m.ch.armL.set(-1.0, 0, 0);
        m.ch.armR.set(-1.0, 0, 0);
      } else if (!this.onGround) {
        m.ch.legL.x = damp(m.ch.legL.x, -0.7, 10, dt);
        m.ch.legR.x = damp(m.ch.legR.x, 0.35, 10, dt);
        m.ch.armL.x = damp(m.ch.armL.x, -0.4, 10, dt);
        m.ch.armR.x = damp(m.ch.armR.x, -0.4, 10, dt);
        m.ch.armL.z = damp(m.ch.armL.z, 0.5, 10, dt);
        m.ch.armR.z = damp(m.ch.armR.z, -0.5, 10, dt);
      } else {
        // walk → run: bigger stride, forward lean, pumping arms; idle: breathing + glance around
        const amp = clamp(sp / 10, 0, 1);
        const runK = clamp((sp - this.hero.walk) / (this.hero.run - this.hero.walk + 0.01), 0, 1);
        this.phase += dt * (4 + sp * 0.9);
        const s = Math.sin(this.phase);
        m.ch.legL.set(s * (0.8 + runK * 0.35) * amp, 0, 0);
        m.ch.legR.set(-s * (0.8 + runK * 0.35) * amp, 0, 0);
        m.ch.armL.set(-s * (0.6 + runK * 0.4) * amp - runK * 0.35, 0, 0.08);
        m.ch.armR.set(s * (0.6 + runK * 0.4) * amp - runK * 0.35, 0, -0.08);
        m.inner.rotation.x = runK * 0.16 * amp;
        if (sp < 0.5) {
          this.idleT += dt;
          const br = Math.sin(this.idleT * 1.8);
          m.bob = br * 0.035;
          m.ch.armL.z = 0.1 + br * 0.03;
          m.ch.armR.z = -0.1 - br * 0.03;
          m.ch.head.y = Math.sin(this.idleT * 0.45) * 0.35 * clamp((this.idleT - 2) / 2, 0, 1);
          m.ch.torso.y = Math.sin(this.idleT * 0.45) * 0.08;
        } else {
          this.idleT = 0;
          m.bob = Math.abs(Math.cos(this.phase)) * (0.1 + runK * 0.06) * amp;
          m.ch.head.y = damp(m.ch.head.y, 0, 8, dt);
          m.ch.torso.y = Math.sin(this.phase) * 0.08 * runK;
        }
      }
    }
    if (m.morph > 0.5) {
      // vehicle body dynamics: lean in corners, pitch with acceleration, bank when flying
      const lean = this.steer * clamp(Math.abs(this.vSpeed) / 25, 0, 1);
      if (this.flying) {
        m.inner.rotation.z = -lean * 0.9 - this.steer * 0.3;
        m.inner.rotation.x = -clamp(this.vel.y / 20, -0.4, 0.4);
        m.inner.position.y = Math.sin(performance.now() * 0.003) * 0.12;
      } else m.inner.rotation.z = lean * 0.12;
      m.wheelSpin += (this.vSpeed * dt) / 0.45;
    }
  }
}
