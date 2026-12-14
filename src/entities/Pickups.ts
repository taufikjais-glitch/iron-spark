import * as THREE from 'three';
import { Pool } from '../core/Pool';
import type { Level } from '../world/Level';

export type PickupKind = 'health' | 'energy' | 'core';

interface Pickup {
  kind: PickupKind;
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  t: number;
  life: number;
}

const COLORS: Record<PickupKind, number> = { health: 0x40ff80, energy: 0x40c0ff, core: 0xffc030 };

/** Health / energy orbs dropped by enemies and Spark Cores for the collect mission. */
export class Pickups {
  private pool: Pool<Pickup>;
  private geos: Record<PickupKind, THREE.BufferGeometry> = {
    health: new THREE.OctahedronGeometry(0.45, 0),
    energy: new THREE.OctahedronGeometry(0.45, 0),
    core: new THREE.OctahedronGeometry(0.9, 0),
  };
  onCollect?: (k: PickupKind) => void;
  private all: Pickup[] = [];

  constructor(private scene: THREE.Object3D) {
    this.pool = new Pool<Pickup>(
      () => {
        const mesh = new THREE.Mesh(this.geos.health, new THREE.MeshBasicMaterial({ toneMapped: false }));
        const halo = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending }));
        mesh.add(halo);
        this.scene.add(mesh);
        const p: Pickup = { kind: 'health', mesh, pos: new THREE.Vector3(), t: 0, life: 0 };
        this.all.push(p);
        return p;
      },
      (p) => (p.mesh.visible = false),
    );
  }

  get active() {
    return this.pool.active;
  }

  spawn(kind: PickupKind, x: number, y: number, z: number, life = 20) {
    const p = this.pool.acquire();
    p.kind = kind;
    p.pos.set(x, y, z);
    p.t = Math.random() * 6;
    p.life = kind === 'core' ? Infinity : life;
    p.mesh.geometry = this.geos[kind];
    (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(COLORS[kind]).multiplyScalar(2);
    const halo = p.mesh.children[0] as THREE.Mesh;
    (halo.material as THREE.MeshBasicMaterial).color.setHex(COLORS[kind]);
    halo.scale.setScalar(kind === 'core' ? 1.5 : 0.8);
    p.mesh.visible = true;
    p.mesh.position.copy(p.pos);
    return p;
  }

  update(dt: number, level: Level) {
    const pl = level.player;
    for (let i = this.pool.active.length - 1; i >= 0; i--) {
      const p = this.pool.active[i];
      p.t += dt;
      p.life -= dt;
      if (p.life <= 0) {
        this.pool.release(p);
        continue;
      }
      const dx = pl.pos.x - p.pos.x, dz = pl.pos.z - p.pos.z, dy = pl.pos.y + 1.2 - p.pos.y;
      const d = Math.hypot(dx, dz, dy);
      const reach = pl.radius + (p.kind === 'core' ? 2.6 : 1.6);
      // cores: collect by horizontal distance (a core on a ledge or in a rock still counts)
      const hit = p.kind === 'core' ? Math.hypot(dx, dz) < reach + 0.6 && Math.abs(dy) < 6 : d < reach;
      if (hit && !pl.dead) {
        this.collect(p, level);
        this.pool.release(p);
        continue;
      }
      if (d < 6 && p.kind !== 'core') {
        // magnet
        const k = (1 - d / 6) * 14 * dt;
        p.pos.x += (dx / d) * k;
        p.pos.z += (dz / d) * k;
        p.pos.y += (dy / d) * k;
      }
      p.mesh.position.set(p.pos.x, p.pos.y + Math.sin(p.t * 3) * 0.25, p.pos.z);
      p.mesh.rotation.y = p.t * 2.5;
      if (p.life < 3) p.mesh.visible = Math.floor(p.t * 10) % 2 === 0;
    }
  }

  private collect(p: Pickup, level: Level) {
    const pl = level.player;
    const fx = level.fx;
    if (p.kind === 'health') {
      const h = pl.maxHp * 0.15;
      pl.hp = Math.min(pl.maxHp, pl.hp + h);
      fx.number(p.pos, '+' + Math.round(h), 'heal');
    } else if (p.kind === 'energy') {
      pl.energy = Math.min(pl.maxEnergy, pl.energy + 25);
      fx.number(p.pos, '+25 EN', 'info');
    }
    fx.burst(p.pos, COLORS[p.kind], 14, 6, 0.2, 0.4, 0);
    level.audio.sfx(p.kind === 'core' ? 'core' : 'pickup');
    this.onCollect?.(p.kind);
  }

  clear() {
    this.pool.releaseAll();
  }

  dispose() {
    this.pool.releaseAll();
    for (const p of this.all) {
      p.mesh.removeFromParent();
      (p.mesh.material as THREE.Material).dispose();
    }
    this.all.length = 0;
  }
}
