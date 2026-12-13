import * as THREE from 'three';
import { angleDiff, clamp, easeOutCubic, lerp } from '../core/math';
import { rand } from '../core/Rng';
import type { Input } from '../core/Input';
import type { Level } from '../world/Level';
import type { Player } from './Player';
import type { Hittable } from './types';

interface Step {
  dur: number;
  a0: number;
  a1: number;
  mul: number;
  lunge: number;
  knock: number;
  launch?: number;
  stop: number;
  pose: 'sweepR' | 'sweepL' | 'chop' | 'upper';
}
/** Melee combo chain. The 4th step (Spark Uppercut) is an upgrade. */
const STEPS: Step[] = [
  { dur: 0.34, a0: 0.08, a1: 0.2, mul: 1, lunge: 5, knock: 4, stop: 0.035, pose: 'sweepR' },
  { dur: 0.34, a0: 0.08, a1: 0.2, mul: 1.15, lunge: 5, knock: 4, stop: 0.035, pose: 'sweepL' },
  { dur: 0.5, a0: 0.17, a1: 0.3, mul: 1.75, lunge: 8, knock: 16, stop: 0.08, pose: 'chop' },
  { dur: 0.55, a0: 0.15, a1: 0.3, mul: 2.4, lunge: 6, knock: 6, launch: 15, stop: 0.11, pose: 'upper' },
];

const _v = new THREE.Vector3();
const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
const _r = new THREE.Vector3();

/** Player weapons: melee combo, ranged fire, special abilities, aerial slam, spin. */
export class PlayerCombat {
  private step = -1;
  private t = 0;
  private queued = false;
  private hitSet = new Set<Hittable>();
  private comboIdle = 0;
  private shootCd = 0;
  private shootPose = 0;
  private twin = 1;
  private charge = 0;
  private spinT = 0;
  private slamPending: 'none' | 'aerial' | 'special' = 'none';
  private wasGround = true;
  private special: { kind: string; t: number; n: number } | null = null;
  private trailT = 0;

  constructor(private p: Player, private level: Level) {}

  get attacking() {
    return this.step >= 0 || this.spinT > 0;
  }
  moveSlow() {
    if (this.spinT > 0) return 0.6;
    if (this.step >= 0) return 0.3;
    return 1;
  }
  isAiming() {
    return this.shootPose > 0 && this.step < 0;
  }

  private dmg(mul: number) {
    return this.p.hero.melee.dmg * mul * this.p.stats.dmgMul;
  }

  update(dt: number, input: Input) {
    const p = this.p;
    const L = this.level;
    if (this.shootCd > 0) this.shootCd -= dt;
    if (this.shootPose > 0) this.shootPose -= dt;
    const robot = p.mode === 'robot' && !p.transforming && !p.dead;
    const canAct = robot && !p.dodging && !this.special;

    // ---------------- landing slams (aerial upgrade / Granite special)
    if (this.slamPending !== 'none' && p.onGround && !this.wasGround) {
      const sp = this.slamPending === 'special';
      const r = sp ? 9 : 5.5;
      L.playerAoe(p.pos, r, this.dmg(sp ? 2.6 : 1.6), sp ? 18 : 10, sp ? 12 : 8, 'special');
      L.fx.ring(p.pos, 0x9dff3a, 0.5, r * 1.2, 0.5);
      L.fx.ring(p.pos, 0xffffff, 0.3, r * 0.8, 0.3);
      L.fx.burst(_v.copy(p.pos).setY(0.3), 0xffd080, 40, 16, 0.3, 0.6);
      L.fx.chunks(p.pos, 0x6a5a4a, 12, 12);
      L.shake(sp ? 0.7 : 0.45, p.pos);
      L.hitStop(sp ? 0.09 : 0.05);
      L.audio.sfx('slam', p.pos);
      this.slamPending = 'none';
    }
    this.wasGround = p.onGround;

    // ---------------- melee
    if (input.consume('attack')) {
      if (!robot) {
        /* vehicle mode: ramming only */
      } else if (!p.onGround && p.stats.aerial && this.slamPending === 'none' && canAct) {
        this.slamPending = 'aerial';
        p.vel.y = -30;
        L.audio.sfx('whoosh');
      } else if (canAct) {
        if (this.step < 0) this.startStep(0);
        else if (this.t > STEPS[this.step].dur * 0.35) this.queued = true;
      }
    }
    if (this.step >= 0) {
      const s = STEPS[this.step];
      const spd = p.hero.melee.speed;
      this.t += dt * spd;
      if (this.t >= s.a0 && this.t <= s.a1) this.meleeSweep(s, this.p.hero.melee.arc, false);
      if (this.t >= s.dur) {
        const maxStep = p.stats.combo4 ? 3 : 2;
        if (this.queued && this.step < maxStep) this.startStep(this.step + 1);
        else {
          this.step = -1;
          this.comboIdle = 0;
        }
      }
    } else this.comboIdle += dt;

    // spin attack (upgrade): keep holding attack after a swing
    if (p.stats.spin && robot && this.step < 0 && this.spinT <= 0 && input.isHeld('attack')) {
      this.charge += dt;
      if (this.charge > 0.35) {
        this.charge = -99;
        this.spinT = 0.55;
        this.hitSet.clear();
        L.audio.sfx('whoosh');
      }
    } else if (!input.isHeld('attack')) this.charge = 0;
    if (this.spinT > 0) {
      const prev = this.spinT;
      this.spinT -= dt;
      if ((prev > 0.38 && this.spinT <= 0.38) || (prev > 0.15 && this.spinT <= 0.15)) this.hitSet.clear();
      this.meleeSweep({ dur: 0, a0: 0, a1: 0, mul: 1.3, lunge: 0, knock: 10, stop: 0.03, pose: 'sweepR' }, 7, true);
      p.model.inner.rotation.y = (1 - this.spinT / 0.55) * Math.PI * 4;
      if (Math.random() < 0.6) L.fx.trail(_v.set(p.pos.x + rand(-2, 2), p.pos.y + 1.5, p.pos.z + rand(-2, 2)), 0x66e6ff, 0.25, 0.25);
    }

    // ---------------- ranged
    const rangedOk = (robot && !p.dodging && this.step < 0 && this.spinT <= 0) || (p.mode === 'vehicle' && p.hero.ranged.vehicle && !p.transforming);
    if (input.isHeld('shoot') && rangedOk) {
      if (this.shootCd <= 0) {
        this.fire();
        this.shootCd = 1 / p.hero.ranged.rate;
      }
      this.shootPose = 0.3;
    }
    input.consume('shoot');

    // ---------------- special
    if (input.consume('special') && !this.special && !p.dead && !p.transforming) {
      const sp = p.hero.special;
      const vehicleOk = sp.kind === 'barrage';
      if ((robot || vehicleOk) && p.energy >= sp.cost) {
        p.energy -= sp.cost;
        this.startSpecial(sp.kind);
      } else if (p.energy < sp.cost) L.hud?.flashEnergy();
    }
    if (this.special) this.updateSpecial(dt);

    this.pose(dt);
  }

  // ------------------------------------------------------------------ melee
  private startStep(i: number) {
    const p = this.p;
    this.step = i;
    this.t = 0;
    this.queued = false;
    this.hitSet.clear();
    // soft lock onto the nearest enemy in front of the camera
    const t = this.level.meleeAssist(p.pos, 7.5);
    if (t) p.yaw = Math.atan2(t.pos.x - p.pos.x, t.pos.z - p.pos.z);
    else if (Math.hypot(p.aim.x, p.aim.z) > 0.1 && this.comboIdle > 0.25) p.yaw = Math.atan2(p.aim.x, p.aim.z);
    const s = STEPS[i];
    p.forward(_v);
    p.vel.x += _v.x * s.lunge;
    p.vel.z += _v.z * s.lunge;
    this.level.audio.sfx(i >= 2 ? 'swingHeavy' : 'swing');
  }

  private meleeSweep(s: Step, arc: number, all: boolean) {
    const p = this.p;
    const L = this.level;
    const range = p.hero.melee.range * (all ? 1.1 : 1) * (this.step === 3 ? 1.15 : 1);
    for (const t of L.hostiles) {
      if (!t.alive || this.hitSet.has(t)) continue;
      const dx = t.pos.x - p.pos.x, dz = t.pos.z - p.pos.z;
      const d = Math.hypot(dx, dz) - t.radius;
      if (d > range) continue;
      if (!all && d > 0.6 && Math.abs(angleDiff(p.yaw, Math.atan2(dx, dz))) > arc / 2) continue;
      const cy = t.pos.y + t.height * 0.5;
      if (Math.abs(cy - (p.pos.y + 1.5)) > t.height * 0.5 + 2.2) continue;
      this.hitSet.add(t);
      _v.set(dx, 0, dz).normalize();
      _o.copy(t.pos).addScaledVector(_v, -t.radius * 0.8);
      _o.y = clamp(p.pos.y + 1.6, t.pos.y + 0.3, t.pos.y + t.height - 0.2);
      L.hit(t, { dmg: this.dmg(s.mul), from: p.pos, kind: 'melee', knock: s.knock, launch: s.launch, stop: s.stop, stun: this.step === 2 ? 0.45 : undefined }, _o);
      p.energy = Math.min(p.maxEnergy, p.energy + 3);
    }
  }

  // ------------------------------------------------------------------ ranged
  private fire() {
    const p = this.p;
    const L = this.level;
    const r = p.hero.ranged;
    const veh = p.mode === 'vehicle';
    p.forward(_d);
    _r.set(-_d.z, 0, _d.x); // right-hand side
    const sideK = r.kind === 'twin' ? (this.twin = -this.twin) : -1;
    if (veh) _o.copy(p.pos).addScaledVector(_d, 2.2).setY(p.pos.y + (p.flying ? 1 : 1.6));
    else _o.copy(p.pos).addScaledVector(_d, 0.9).addScaledVector(_r, sideK * 0.9 * p.hero.scale).setY(p.pos.y + 2.1 * p.hero.scale);
    // aim: assisted target near the crosshair, else along the camera ray
    const aim = L.aimAssist(_o, veh ? 0.35 : 0.3, 80, veh ? _d : null);
    const dir = _v;
    if (aim) {
      dir.copy(aim.pos).setY(aim.pos.y + aim.height * 0.55).sub(_o).normalize();
    } else if (veh) dir.copy(_d);
    else L.cameraAimDir(_o, dir);
    const dmg = r.dmg * p.stats.dmgMul;
    switch (r.kind) {
      case 'cannon':
        L.projectiles.spawn({ pos: _o, vel: dir.multiplyScalar(r.speed), dmg, team: 'player', size: 1.4, color: 0x66e6ff, knock: 5 });
        L.audio.sfx('cannon');
        break;
      case 'twin':
        L.projectiles.spawn({ pos: _o, vel: dir.multiplyScalar(r.speed), dmg, team: 'player', size: 0.9, color: 0x4dc3ff, knock: 1.5 });
        L.audio.sfx('blaster');
        break;
      case 'missile': {
        const tgt = aim ?? L.nearestHostile(_o, 60, _d, 0.7);
        dir.y += 0.25;
        dir.normalize();
        L.projectiles.spawn({ pos: _o, vel: dir.multiplyScalar(r.speed), dmg, team: 'player', kind: 'missile', size: 1.2, color: 0xffd0a0, splash: r.splash, target: tgt, turn: 5, life: 3, knock: 6 });
        L.audio.sfx('missile');
        break;
      }
      case 'heavy':
        L.projectiles.spawn({ pos: _o, vel: dir.multiplyScalar(r.speed), dmg, team: 'player', kind: 'shell', size: 2.2, color: 0xb8ff60, splash: r.splash, knock: 14, life: 2 });
        if (!veh) p.vel.addScaledVector(_d, -4);
        L.shake(0.15);
        L.audio.sfx('heavyCannon');
        break;
    }
    L.fx.flash(_o, 0xaaf0ff, 0.15, 0.6, 0.08);
  }

  // ------------------------------------------------------------------ specials
  private startSpecial(kind: string) {
    const p = this.p;
    const L = this.level;
    this.special = { kind, t: 0, n: 0 };
    this.hitSet.clear();
    L.audio.sfx('special');
    switch (kind) {
      case 'shieldBash': {
        const t = L.meleeAssist(p.pos, 14);
        if (t) p.yaw = Math.atan2(t.pos.x - p.pos.x, t.pos.z - p.pos.z);
        p.invuln = Math.max(p.invuln, 0.7);
        break;
      }
      case 'dash':
        if (Math.hypot(p.aim.x, p.aim.z) > 0.1) p.yaw = Math.atan2(p.aim.x, p.aim.z);
        p.invuln = Math.max(p.invuln, 0.45);
        break;
      case 'slam':
        if (p.onGround) p.vel.y = 13;
        else p.vel.y = -30;
        this.slamPending = 'special';
        this.wasGround = false;
        p.invuln = Math.max(p.invuln, 0.5);
        break;
    }
  }

  private updateSpecial(dt: number) {
    const s = this.special!;
    const p = this.p;
    const L = this.level;
    s.t += dt;
    p.forward(_d);
    switch (s.kind) {
      case 'shieldBash': {
        p.force(_d.x * 27, _d.z * 27, dt * 1.5);
        _o.copy(p.pos).addScaledVector(_d, 1.8).setY(p.pos.y + 1.6);
        L.fx.burst(_o, 0x66d9ff, 3, 4, 0.25, 0.2, 0);
        if (Math.random() < 0.3) L.fx.flash(_o, 0x55c8ff, 1.2, 1.8, 0.1);
        for (const t of L.hostiles) {
          if (!t.alive || this.hitSet.has(t)) continue;
          if (t.pos.distanceTo(_o) > 2.8 + t.radius) continue;
          this.hitSet.add(t);
          L.hit(t, { dmg: this.dmg(2), from: p.pos, kind: 'special', knock: 24, stun: 1.2, stop: 0.07 }, _v.copy(t.pos).setY(t.pos.y + 1.5));
        }
        if (s.t > 0.6) this.special = null;
        break;
      }
      case 'dash': {
        p.force(_d.x * 58, _d.z * 58, dt * 1.5);
        p.model.setOpacity(0.35);
        for (let i = 0; i < 4; i++) L.fx.trail(_v.set(p.pos.x + rand(-0.6, 0.6), p.pos.y + rand(0.5, 3), p.pos.z + rand(-0.6, 0.6)), 0x8fdcff, 0.3, 0.35);
        for (const t of L.hostiles) {
          if (!t.alive || this.hitSet.has(t)) continue;
          if (t.pos.distanceTo(p.pos) > 2.6 + t.radius) continue;
          this.hitSet.add(t);
          L.hit(t, { dmg: this.dmg(1.7), from: p.pos, kind: 'special', knock: 6, stun: 0.6, stop: 0.04 }, _v.copy(t.pos).setY(t.pos.y + 1.5));
        }
        if (s.t > 0.26) {
          this.special = null;
          p.model.setOpacity(1);
          // lightning discharge at the end of the dash
          L.playerAoe(p.pos, 4.5, this.dmg(0.8), 8, 0, 'special');
          L.fx.ring(p.pos, 0x8fdcff, 0.3, 5, 0.3);
        }
        break;
      }
      case 'barrage': {
        const iv = 0.06;
        while (s.n < 10 && s.t >= s.n * iv) {
          const targets = L.hostilesByDistance(p.pos, 70);
          const tgt = targets.length ? targets[s.n % targets.length] : null;
          _o.copy(p.pos).setY(p.pos.y + 2.6);
          _r.set(-_d.z, 0, _d.x).multiplyScalar(rand(-1, 1));
          const v = _v.copy(_d).add(_r).setY(rand(0.6, 1.2)).normalize().multiplyScalar(26);
          L.projectiles.spawn({ pos: _o, vel: v, dmg: p.hero.ranged.dmg * 1.3 * p.stats.dmgMul, team: 'player', kind: 'missile', size: 1.1, color: 0xffd0a0, splash: 3, target: tgt, turn: 4, life: 3.5, knock: 6 });
          L.audio.sfx('missile');
          s.n++;
        }
        if (s.n >= 10) this.special = null;
        break;
      }
      case 'slam': {
        if (p.vel.y < 4 && !p.onGround && this.slamPending === 'special') p.vel.y = Math.min(p.vel.y, -32);
        if (this.slamPending === 'none' || s.t > 2) this.special = null;
        this.trailT -= dt;
        if (this.trailT <= 0) {
          this.trailT = 0.03;
          L.fx.trail(_v.copy(p.pos).setY(p.pos.y + 1), 0x9dff3a, 0.4, 0.3);
        }
        break;
      }
    }
  }

  // ------------------------------------------------------------------ arm poses (override walk cycle)
  private pose(dt: number) {
    const m = this.p.model;
    if (this.p.mode !== 'robot') return;
    if (this.step >= 0) {
      const s = STEPS[this.step];
      const k = easeOutCubic(clamp((this.t - s.a0 * 0.4) / (s.a1 - s.a0 * 0.4), 0, 1));
      switch (s.pose) {
        case 'sweepR':
          m.ch.armR.set(-1.5, lerp(1.4, -1.2, k), 0);
          break;
        case 'sweepL':
          m.ch.armR.set(-1.5, lerp(-1.2, 1.4, k), 0);
          break;
        case 'chop':
          m.ch.armR.set(lerp(-3.1, -0.4, k), 0, 0);
          break;
        case 'upper':
          m.ch.armR.set(lerp(0.4, -3.0, k), 0, 0);
          break;
      }
      m.ch.armL.set(-0.9, 0, 0.3);
    } else if (this.special?.kind === 'shieldBash') {
      m.ch.armL.set(-1.5, -0.6, 0);
      m.ch.armR.set(-1.5, 0.6, 0);
    } else if (this.shootPose > 0) {
      const kind = this.p.hero.ranged.kind;
      m.ch.armR.set(-1.55, 0, 0);
      if (kind === 'twin' || kind === 'missile') m.ch.armL.set(-1.55, 0, 0);
    }
    void dt;
  }
}
