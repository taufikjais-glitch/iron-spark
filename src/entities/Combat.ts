import * as THREE from 'three';
import { angleDiff, clamp, easeOutCubic, lerp } from '../core/math';
import { rand } from '../core/Rng';
import type { Input } from '../core/Input';
import type { Level } from '../world/Level';
import type { Player } from './Player';
import type { Hittable } from './types';
import type { ActiveSkill } from '../data/heroes';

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
  private special: { sk: ActiveSkill; t: number; n: number; dir: THREE.Vector3 } | null = null;
  /** Index of the skill being used (HUD flash). */
  lastSkill = -1;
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

  /** Bonus multiplier while cloaked (Phase Cloak): the first hits out of stealth hit hard. */
  private cloakMul() {
    return this.p.cloakT > 0 ? 1.6 : 1;
  }
  private dmg(mul: number) {
    const s = this.p.stats;
    return this.p.hero.melee.dmg * mul * s.dmgMul * s.meleeMul * this.cloakMul();
  }
  private rdmg(mul: number) {
    const s = this.p.stats;
    return this.p.hero.ranged.dmg * mul * s.dmgMul * s.rangedMul * this.cloakMul();
  }
  /** Skill damage grows 8% per hero rank. */
  private skillMul() {
    return 1 + (this.p.stats.rank - 1) * 0.08;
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

    // ---------------- active skills (Q / R, or the two skill buttons)
    for (let i = 0; i < 2; i++) {
      if (!input.consume(i === 0 ? 'special' : 'special2')) continue;
      if (this.special || p.dead || p.transforming) continue;
      const sk = p.hero.actives[i];
      if (!(robot || (p.mode === 'vehicle' && sk.p.vehicle))) continue;
      if (p.cd[i] > 0) {
        L.hud?.flashSkill(i);
        continue;
      }
      if (p.energy < sk.cost) {
        L.hud?.flashEnergy();
        L.hud?.flashSkill(i);
        continue;
      }
      p.energy -= sk.cost;
      p.cdMax[i] = sk.cd * p.stats.cdMul;
      p.cd[i] = p.cdMax[i];
      this.lastSkill = i;
      L.onSkill(i);
      this.startSpecial(sk);
    }
    if (this.special) this.updateSpecial(dt);
    this.updateAura(dt);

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
    const dmg = this.rdmg(1);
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
      case 'rifle':
        L.projectiles.spawn({ pos: _o, vel: dir.multiplyScalar(r.speed), dmg, team: 'player', size: 1.1, color: 0x2af0ff, knock: 7, life: 1.2 });
        L.fx.beam(_o, _v.copy(_o).addScaledVector(dir, 6), 0x2af0ff, 0.08, 0.5);
        L.audio.sfx('heavyCannon');
        L.shake(0.08);
        break;
      case 'flame': {
        for (let i = 0; i < 2; i++) {
          const v = _v.copy(dir).add(_r.set(rand(-0.12, 0.12), rand(-0.06, 0.08), rand(-0.12, 0.12))).normalize().multiplyScalar(r.speed * rand(0.85, 1.1));
          L.projectiles.spawn({ pos: _o, vel: v, dmg: dmg * 0.5, team: 'player', size: 1.3, color: i ? 0xffb030 : 0xff5a1a, knock: 0.6, life: 0.36 });
        }
        if (Math.random() < 0.4) L.audio.sfx('sizzle');
        break;
      }
      case 'beam':
        L.projectiles.spawn({ pos: _o, vel: dir.multiplyScalar(r.speed), dmg, team: 'player', size: 0.8, color: 0xff5ad6, knock: 1 });
        L.audio.sfx('blaster');
        break;
      case 'heavy':
        L.projectiles.spawn({ pos: _o, vel: dir.multiplyScalar(r.speed), dmg, team: 'player', kind: 'shell', size: 2.2, color: 0xb8ff60, splash: r.splash, knock: 14, life: 2 });
        if (!veh) p.vel.addScaledVector(_d, -4);
        L.shake(0.15);
        L.audio.sfx('heavyCannon');
        break;
    }
    L.fx.flash(_o, 0xaaf0ff, 0.15, 0.6, 0.08);
  }

  // ------------------------------------------------------------------ active skills
  private startSpecial(sk: ActiveSkill) {
    const p = this.p;
    const L = this.level;
    const q = sk.p;
    const col = q.color ?? 0x55e6ff;
    this.special = { sk, t: 0, n: 0, dir: new THREE.Vector3() };
    this.hitSet.clear();
    L.audio.sfx('special');
    // face the nearest target (or the aim direction)
    const t = L.meleeAssist(p.pos, sk.kind === 'charge' ? 16 : 12);
    if (t && sk.kind !== 'lance') p.yaw = Math.atan2(t.pos.x - p.pos.x, t.pos.z - p.pos.z);
    else if (Math.hypot(p.aim.x, p.aim.z) > 0.1) p.yaw = Math.atan2(p.aim.x, p.aim.z);
    p.forward(this.special.dir);
    switch (sk.kind) {
      case 'charge':
        p.invuln = Math.max(p.invuln, (q.dur ?? 0.5) + 0.1);
        break;
      case 'leap':
        if (p.onGround) p.vel.y = 13;
        else p.vel.y = -30;
        this.slamPending = 'special';
        this.wasGround = false;
        p.invuln = Math.max(p.invuln, 0.5);
        break;
      case 'aura':
        p.auraT = q.dur ?? 6;
        p.auraDr = q.dr ?? 0.4;
        L.fx.ring(p.pos, col, 0.4, (q.r ?? 5) * 1.3, 0.5);
        break;
      case 'shield':
        p.shieldMax = p.shieldHp = p.maxHp * (q.amount ?? 0.5);
        p.shieldT = q.dur ?? 8;
        L.fx.ring(_v.copy(p.pos).setY(p.pos.y + 1.5), col, 0.4, 4, 0.4);
        L.banner(`${sk.name} · +${Math.round(p.shieldHp)} shield`, 'info', 1.6);
        this.special = null;
        break;
      case 'cloak':
        p.cloakT = q.dur ?? 5;
        L.fx.burst(_v.copy(p.pos).setY(p.pos.y + 1.6), 0x2af0ff, 24, 6, 0.3, 0.5);
        L.loseTrack();
        this.special = null;
        break;
      case 'heal': {
        const amt = p.maxHp * (q.amount ?? 0.3) * this.skillMul();
        p.hp = Math.min(p.maxHp, p.hp + amt);
        L.healAllies(p.pos, q.r ?? 12, amt);
        L.fx.ring(p.pos, col, 0.4, (q.r ?? 12) * 1.1, 0.6);
        L.fx.burst(_v.copy(p.pos).setY(p.pos.y + 1.5), col, 30, 6, 0.35, 0.7);
        L.fx.number(_v.copy(p.pos).setY(p.pos.y + 3.4), amt, 'heal');
        this.special = null;
        break;
      }
    }
  }

  private updateSpecial(dt: number) {
    const s = this.special!;
    const q = s.sk.p;
    const p = this.p;
    const L = this.level;
    const col = q.color ?? 0x55e6ff;
    const sm = this.skillMul();
    s.t += dt;
    p.forward(_d);
    switch (s.sk.kind) {
      case 'charge': {
        const sp = q.speed ?? 30;
        p.force(_d.x * sp, _d.z * sp, dt * 1.5);
        if (q.blink) {
          p.model.setOpacity(0.35);
          for (let i = 0; i < 4; i++) L.fx.trail(_v.set(p.pos.x + rand(-0.6, 0.6), p.pos.y + rand(0.5, 3), p.pos.z + rand(-0.6, 0.6)), col, 0.3, 0.35);
        } else {
          _o.copy(p.pos).addScaledVector(_d, 1.8).setY(p.pos.y + 1.6);
          L.fx.burst(_o, col, 3, 4, 0.25, 0.2, 0);
          if (Math.random() < 0.3) L.fx.flash(_o, col, 1.2, 1.8, 0.1);
        }
        for (const t of L.hostiles) {
          if (!t.alive || this.hitSet.has(t)) continue;
          if (Math.hypot(t.pos.x - p.pos.x - _d.x * 1.4, t.pos.z - p.pos.z - _d.z * 1.4) > 2.8 + t.radius) continue;
          this.hitSet.add(t);
          L.hit(t, { dmg: this.dmg((q.dmg ?? 2) * sm), from: p.pos, kind: 'special', knock: q.knock ?? 10, stun: q.stun, stop: 0.06 }, _v.copy(t.pos).setY(t.pos.y + 1.5));
        }
        if (s.t > (q.dur ?? 0.5)) {
          this.special = null;
          if (q.blink) {
            p.model.setOpacity(p.cloakT > 0 ? 0.28 : 1);
            L.playerAoe(p.pos, 4.5, this.dmg(0.8 * sm), 8, 0, 'special');
            L.fx.ring(p.pos, col, 0.3, 5, 0.3);
          }
        }
        break;
      }
      case 'pulse': {
        const ticks = q.ticks ?? 1;
        const dur = q.dur ?? 0;
        const r = q.r ?? 6;
        while (s.n < ticks && s.t >= (ticks > 1 ? (s.n / (ticks - 1)) * dur : 0)) {
          L.playerAoe(p.pos, r, this.dmg((q.dmg ?? 1) * sm), q.knock ?? 8, q.launch ?? 0, 'special');
          L.fx.ring(p.pos, col, 0.4, r * 1.2, 0.4);
          if (ticks === 1) {
            L.fx.ring(p.pos, 0xffffff, 0.25, r * 0.8, 0.3);
            L.fx.burst(_v.copy(p.pos).setY(0.3), col, 40, 16, 0.3, 0.6);
            L.fx.chunks(p.pos, 0x6a5a4a, 12, 12);
            L.shake(0.6, p.pos);
            L.hitStop(0.08);
            L.audio.sfx('slam', p.pos);
          } else L.audio.sfx('whoosh');
          s.n++;
        }
        if (ticks > 1) {
          p.model.inner.rotation.y = (s.t / Math.max(0.01, dur)) * Math.PI * 4;
          for (let i = 0; i < 2; i++) L.fx.trail(_v.set(p.pos.x + rand(-r * 0.6, r * 0.6), p.pos.y + 1.5, p.pos.z + rand(-r * 0.6, r * 0.6)), col, 0.25, 0.25);
        }
        if (s.n >= ticks) this.special = null;
        break;
      }
      case 'leap': {
        if (p.vel.y < 4 && !p.onGround && this.slamPending === 'special') p.vel.y = Math.min(p.vel.y, -32);
        if (this.slamPending === 'none' || s.t > 2) this.special = null;
        this.trailT -= dt;
        if (this.trailT <= 0) {
          this.trailT = 0.03;
          L.fx.trail(_v.copy(p.pos).setY(p.pos.y + 1), col, 0.4, 0.3);
        }
        break;
      }
      case 'volley': {
        const n = q.n ?? 8;
        const iv = q.proj === 'shell' ? 0.14 : 0.06;
        while (s.n < n && s.t >= s.n * iv) {
          const targets = L.hostilesByDistance(p.pos, 70);
          const tgt = targets.length ? targets[s.n % targets.length] : null;
          _o.copy(p.pos).setY(p.pos.y + 2.8);
          if (q.proj === 'shell') {
            // high-arc shell that lands on the target
            const tx = tgt ? tgt.pos.x : p.pos.x + _d.x * 20 + rand(-4, 4);
            const tz = tgt ? tgt.pos.z : p.pos.z + _d.z * 20 + rand(-4, 4);
            const dx = tx - _o.x, dz = tz - _o.z;
            const T = 1.1;
            const v = _v.set(dx / T, 15 * T * 0.5 + (0 - _o.y) / T, dz / T);
            L.projectiles.spawn({ pos: _o, vel: v, dmg: this.rdmg((q.dmg ?? 1) * sm), team: 'player', kind: 'shell', size: 2, color: col, splash: 5, knock: 12, life: 3, gravity: 15 });
            L.audio.sfx('heavyCannon');
          } else {
            _r.set(-_d.z, 0, _d.x).multiplyScalar(rand(-1, 1));
            const v = _v.copy(_d).add(_r).setY(rand(0.6, 1.2)).normalize().multiplyScalar(26);
            L.projectiles.spawn({ pos: _o, vel: v, dmg: this.rdmg((q.dmg ?? 1) * sm), team: 'player', kind: 'missile', size: 1.1, color: 0xffd0a0, splash: 3, target: tgt, turn: 4, life: 3.5, knock: 6 });
            L.audio.sfx('missile');
          }
          s.n++;
        }
        if (s.n >= n) this.special = null;
        break;
      }
      case 'cone': {
        const ticks = q.ticks ?? 1;
        const dur = q.dur ?? 0.3;
        const r = q.r ?? 8;
        const half = (q.angle ?? 1.2) / 2;
        _o.copy(p.pos).addScaledVector(_d, 1.2).setY(p.pos.y + 1.6);
        for (let i = 0; i < 3; i++) {
          const a = p.yaw + rand(-half, half);
          L.fx.trail(_v.set(_o.x + Math.sin(a) * rand(1, r), _o.y + rand(-0.5, 0.5), _o.z + Math.cos(a) * rand(1, r)), col, 0.45, 0.3);
        }
        while (s.n < ticks && s.t >= (ticks > 1 ? (s.n / ticks) * dur : 0)) {
          for (const t of L.hostiles) {
            if (!t.alive) continue;
            const dx = t.pos.x - p.pos.x, dz = t.pos.z - p.pos.z;
            const d = Math.hypot(dx, dz) - t.radius;
            if (d > r || Math.abs(angleDiff(p.yaw, Math.atan2(dx, dz))) > half + 0.15) continue;
            L.hit(t, { dmg: this.dmg((q.dmg ?? 1) * sm), from: p.pos, kind: 'special', knock: q.knock ?? 4, stop: ticks > 1 ? 0 : 0.05 }, _v.copy(t.pos).setY(t.pos.y + 1.4));
          }
          if (ticks === 1) L.audio.sfx('whoosh');
          s.n++;
        }
        if (s.t >= dur && s.n >= ticks) this.special = null;
        break;
      }
      case 'lance': {
        const ticks = q.ticks ?? 1;
        const dur = q.dur ?? 0;
        const len = q.len ?? 50;
        // aim along the camera ray
        _o.copy(p.pos).setY(p.pos.y + 2.1 * p.hero.scale);
        const aim = L.aimAssist(_o, 0.25, len, null);
        if (aim) s.dir.copy(aim.pos).setY(aim.pos.y + aim.height * 0.5).sub(_o).setY(0).normalize();
        else if (Math.hypot(p.aim.x, p.aim.z) > 0.1) s.dir.set(p.aim.x, 0, p.aim.z).normalize();
        p.yaw = Math.atan2(s.dir.x, s.dir.z);
        while (s.n < ticks && s.t >= (ticks > 1 ? (s.n / ticks) * dur : 0)) {
          for (const t of L.hostiles) {
            if (!t.alive) continue;
            const tx = t.pos.x - _o.x, tz = t.pos.z - _o.z;
            const along = tx * s.dir.x + tz * s.dir.z;
            if (along < 0 || along > len) continue;
            if (Math.abs(tx * s.dir.z - tz * s.dir.x) > (q.width ?? 1.2) + t.radius) continue;
            L.hit(t, { dmg: this.rdmg((q.dmg ?? 1) * sm), from: p.pos, kind: 'special', knock: ticks > 1 ? 1 : 8, stop: ticks > 1 ? 0 : 0.05 }, _v.copy(t.pos).setY(t.pos.y + t.height * 0.55));
          }
          L.fx.beam(_o, _v.copy(_o).addScaledVector(s.dir, len), col, ticks > 1 ? 0.12 : 0.25, ticks > 1 ? 0.7 : 1.1);
          L.audio.sfx(ticks > 1 ? 'blaster' : 'heavyCannon');
          if (ticks === 1) L.shake(0.25);
          s.n++;
        }
        if (s.t >= dur && s.n >= ticks) this.special = null;
        break;
      }
      case 'aura':
        this.special = null;
        break;
      default:
        this.special = null;
    }
  }

  /** Per-frame aura damage (called even when no skill animation is running). */
  updateAura(dt: number) {
    const p = this.p;
    if (p.auraT <= 0) return;
    const sk = p.hero.actives.find((a) => a.kind === 'aura');
    if (!sk) return;
    this.trailT -= dt;
    const L = this.level;
    const r = sk.p.r ?? 5;
    if (Math.random() < 0.5) {
      const a = rand(0, Math.PI * 2);
      L.fx.trail(_v.set(p.pos.x + Math.cos(a) * r * 0.8, p.pos.y + rand(0.3, 2.5), p.pos.z + Math.sin(a) * r * 0.8), sk.p.color ?? 0xffcc33, 0.35, 0.3);
    }
    this.auraTick = (this.auraTick ?? 0) - dt;
    if (this.auraTick <= 0) {
      this.auraTick = 0.5;
      L.playerAoe(p.pos, r, this.dmg((sk.p.dmg ?? 0.3) * this.skillMul()), 3, 0, 'special');
      L.fx.ring(p.pos, sk.p.color ?? 0xffcc33, 0.25, r * 1.1, 0.25);
    }
  }
  private auraTick = 0;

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
    } else if (this.special && (this.special.sk.kind === 'charge' || this.special.sk.kind === 'lance' || this.special.sk.kind === 'cone')) {
      m.ch.armL.set(-1.5, -0.6, 0);
      m.ch.armR.set(-1.5, 0.6, 0);
    } else if (this.shootPose > 0) {
      const kind = this.p.hero.ranged.kind;
      m.ch.armR.set(-1.55, 0, 0);
      if (kind === 'twin' || kind === 'missile' || kind === 'beam') m.ch.armL.set(-1.55, 0, 0);
      if (kind === 'rifle') m.ch.armL.set(-1.45, -0.5, 0);
    }
    void dt;
  }
}
