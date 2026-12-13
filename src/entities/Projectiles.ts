import * as THREE from 'three';
import { Pool } from '../core/Pool';
import type { Level } from '../world/Level';
import type { Hittable, Team } from './types';

export type ProjKind = 'bolt' | 'missile' | 'mortar' | 'orb' | 'shell';

export interface Proj {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  dmg: number;
  team: Team;
  kind: ProjKind;
  radius: number;
  life: number;
  size: number;
  color: number;
  splash: number;
  knock: number;
  gravity: number;
  turn: number;
  target: Hittable | null;
  trailT: number;
}

const MAX = 600;
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _z = new THREE.Vector3(0, 0, 1);
const _d = new THREE.Vector3();
const _t = new THREE.Vector3();

/** All projectiles share ONE instanced mesh; projectile objects are pooled. */
export class Projectiles {
  readonly mesh: THREE.InstancedMesh;
  private pool = new Pool<Proj>(() => ({
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    dmg: 0,
    team: 'player',
    kind: 'bolt',
    radius: 0.4,
    life: 0,
    size: 1,
    color: 0xffffff,
    splash: 0,
    knock: 2,
    gravity: 0,
    turn: 0,
    target: null,
    trailT: 0,
  }));

  constructor() {
    const g = new THREE.CapsuleGeometry(0.5, 1, 2, 6);
    g.rotateX(Math.PI / 2);
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ toneMapped: false }), MAX);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, _c);
    this.pool.prewarm(64);
  }

  get active() {
    return this.pool.active;
  }

  spawn(o: Partial<Proj> & { pos: THREE.Vector3; vel: THREE.Vector3; dmg: number; team: Team }): Proj | null {
    if (this.pool.active.length >= MAX) return null;
    const p = this.pool.acquire();
    p.pos.copy(o.pos);
    p.vel.copy(o.vel);
    p.dmg = o.dmg;
    p.team = o.team;
    p.kind = o.kind ?? 'bolt';
    p.radius = o.radius ?? 0.45;
    p.life = o.life ?? 2.5;
    p.size = o.size ?? 1;
    p.color = o.color ?? (o.team === 'player' ? 0x66e6ff : 0xff3344);
    p.splash = o.splash ?? 0;
    p.knock = o.knock ?? 2;
    p.gravity = o.gravity ?? 0;
    p.turn = o.turn ?? 0;
    p.target = o.target ?? null;
    p.trailT = 0;
    return p;
  }

  /** Lobbed shell that lands on (tx,tz) after `time` seconds. */
  lob(from: THREE.Vector3, tx: number, tz: number, time: number, gravity: number, o: Partial<Proj> & { dmg: number; team: Team }) {
    const v = new THREE.Vector3((tx - from.x) / time, (0 - from.y + 0.5 * gravity * time * time) / time, (tz - from.z) / time);
    return this.spawn({ ...o, pos: from, vel: v, kind: 'mortar', gravity, life: time + 1 });
  }

  update(dt: number, level: Level) {
    const list = this.pool.active;
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.life -= dt;
      if (p.life <= 0) {
        if (p.splash > 0) level.explode(p.pos, p.splash, p.dmg, p.team, p.knock);
        this.pool.release(p);
        continue;
      }
      if (p.kind === 'missile' || (p.kind === 'orb' && p.turn > 0)) {
        if (p.target && p.target.alive) {
          _t.copy(p.target.pos);
          _t.y += p.target.height * 0.5;
          _d.subVectors(_t, p.pos).normalize();
          const sp = p.vel.length();
          p.vel.normalize().lerp(_d, Math.min(1, p.turn * dt)).normalize().multiplyScalar(Math.min(sp + 20 * dt, p.kind === 'missile' ? 60 : sp));
        }
        p.trailT -= dt;
        if (p.trailT <= 0) {
          p.trailT = 0.025;
          level.fx.trail(p.pos, p.kind === 'missile' ? 0xff9a40 : p.color, p.kind === 'missile' ? 0.3 : 0.2, 0.35);
        }
      }
      if (p.gravity) p.vel.y -= p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);

      // ground & obstacle impacts
      let impact = p.pos.y <= 0.05;
      if (!impact && p.pos.y < 40) {
        _t.copy(p.pos);
        if (level.world.collide(_t, 0.15)) impact = true;
      }
      if (impact) {
        if (p.splash > 0) level.explode(p.pos, p.splash, p.dmg, p.team, p.knock);
        else level.fx.burst(p.pos, p.color, 5, 5, 0.12, 0.25);
        this.pool.release(p);
        continue;
      }
      // entity hits
      const targets = p.team === 'player' ? level.hostiles : level.friendlies;
      let hit: Hittable | null = null;
      for (const t of targets) {
        if (!t.alive) continue;
        const dx = p.pos.x - t.pos.x, dz = p.pos.z - t.pos.z;
        const rr = t.radius + p.radius;
        if (dx * dx + dz * dz > rr * rr) continue;
        if (p.pos.y < t.pos.y - 0.3 || p.pos.y > t.pos.y + t.height + 0.3) continue;
        hit = t;
        break;
      }
      if (hit) {
        if (p.splash > 0) level.explode(p.pos, p.splash, p.dmg, p.team, p.knock, hit);
        else {
          _d.copy(p.vel).normalize();
          level.hit(hit, { dmg: p.dmg, from: _t.copy(p.pos).addScaledVector(_d, -2), kind: 'ranged', knock: p.knock }, p.pos);
        }
        this.pool.release(p);
      }
    }
    // write instances
    let n = 0;
    for (const p of list) {
      _d.copy(p.vel);
      const sp = _d.length();
      if (sp > 0.001) _q.setFromUnitVectors(_z, _d.divideScalar(sp));
      else _q.identity();
      const w = (p.kind === 'orb' ? 0.7 : p.kind === 'bolt' ? 0.22 : 0.32) * p.size;
      const l = (p.kind === 'orb' ? 0.35 : p.kind === 'bolt' ? 1.1 : 0.6) * p.size;
      _m.compose(p.pos, _q, _s.set(w, w, l));
      this.mesh.setMatrixAt(n, _m);
      this.mesh.setColorAt(n, _c.setHex(p.color).multiplyScalar(2.4));
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  clear() {
    this.pool.releaseAll();
    this.mesh.count = 0;
  }
}
