import * as THREE from 'three';
import { rand } from '../core/Rng';
import { Pool } from '../core/Pool';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Color();
const _e = new THREE.Euler();

/** Instanced particle buffer: one draw call for up to `max` particles. */
class Particles {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private pos: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private size: Float32Array;
  private grav: Float32Array;
  private drag: Float32Array;
  private rot: Float32Array;
  private col: Float32Array;

  constructor(private max: number, material: THREE.Material, geo: THREE.BufferGeometry, private spin: boolean, private boost = 1) {
    this.mesh = new THREE.InstancedMesh(geo, material, max);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color());
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.size = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.rot = new Float32Array(max * 2);
    this.col = new Float32Array(max * 3);
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, color: THREE.Color, gravity = 0, drag = 0) {
    let i = this.n;
    if (i >= this.max) i = Math.floor(Math.random() * this.max);
    else this.n++;
    const i3 = i * 3;
    this.pos[i3] = x;
    this.pos[i3 + 1] = y;
    this.pos[i3 + 2] = z;
    this.vel[i3] = vx;
    this.vel[i3 + 1] = vy;
    this.vel[i3 + 2] = vz;
    this.life[i] = this.maxLife[i] = life;
    this.size[i] = size;
    this.grav[i] = gravity;
    this.drag[i] = drag;
    this.rot[i * 2] = Math.random() * 6;
    this.rot[i * 2 + 1] = Math.random() * 6;
    this.col[i3] = color.r * this.boost;
    this.col[i3 + 1] = color.g * this.boost;
    this.col[i3 + 2] = color.b * this.boost;
  }

  update(dt: number) {
    let i = 0;
    while (i < this.n) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        // swap-remove with last
        const l = --this.n;
        if (i !== l) {
          for (let k = 0; k < 3; k++) {
            this.pos[i * 3 + k] = this.pos[l * 3 + k];
            this.vel[i * 3 + k] = this.vel[l * 3 + k];
            this.col[i * 3 + k] = this.col[l * 3 + k];
          }
          this.life[i] = this.life[l];
          this.maxLife[i] = this.maxLife[l];
          this.size[i] = this.size[l];
          this.grav[i] = this.grav[l];
          this.drag[i] = this.drag[l];
          this.rot[i * 2] = this.rot[l * 2];
          this.rot[i * 2 + 1] = this.rot[l * 2 + 1];
        }
        continue;
      }
      const i3 = i * 3;
      const dr = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i3] *= dr;
      this.vel[i3 + 2] *= dr;
      this.vel[i3 + 1] = this.vel[i3 + 1] * dr - this.grav[i] * dt;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      if (this.pos[i3 + 1] < 0.05 && this.grav[i] > 0) {
        this.pos[i3 + 1] = 0.05;
        this.vel[i3 + 1] *= -0.35;
        this.vel[i3] *= 0.6;
        this.vel[i3 + 2] *= 0.6;
      }
      const t = this.life[i] / this.maxLife[i];
      const s = this.size[i] * (this.spin ? Math.min(1, t * 3) : t);
      if (this.spin) {
        this.rot[i * 2] += dt * 6;
        _q.setFromEuler(_e.set(this.rot[i * 2], this.rot[i * 2 + 1], 0));
      } else _q.identity();
      _m.compose(_p.set(this.pos[i3], this.pos[i3 + 1], this.pos[i3 + 2]), _q, _s.set(s, s, s));
      this.mesh.setMatrixAt(i, _m);
      this.mesh.setColorAt(i, _c.setRGB(this.col[i3], this.col[i3 + 1], this.col[i3 + 2]));
      i++;
    }
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  clear() {
    this.n = 0;
    this.mesh.count = 0;
  }
}

interface Flash {
  mesh: THREE.Mesh;
  t: number;
  dur: number;
  r0: number;
  r1: number;
  kind: 'sphere' | 'ring' | 'tele' | 'beam';
  follow?: () => boolean;
}

interface DmgNum {
  el: HTMLDivElement;
  pos: THREE.Vector3;
  t: number;
  vx: number;
}

/** All transient visual effects: particles, flashes, rings, telegraphs, beams, lights, numbers. */
export class Effects {
  readonly group = new THREE.Group();
  private sparks: Particles;
  private debris: Particles;
  private flashes: Flash[] = [];
  private spherePool: Pool<THREE.Mesh>;
  private ringPool: Pool<THREE.Mesh>;
  private telePool: Pool<THREE.Mesh>;
  private beamPool: Pool<THREE.Mesh>;
  private lights: { l: THREE.PointLight; t: number; dur: number; i0: number }[] = [];
  private nums: Pool<DmgNum>;
  private numLayer: HTMLDivElement;
  private tmpV = new THREE.Vector3();
  onShake?: (t: number) => void;

  constructor(uiRoot: HTMLElement, private camera: THREE.Camera) {
    const sparkMat = new THREE.MeshBasicMaterial({ toneMapped: false, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    this.sparks = new Particles(1800, sparkMat, new THREE.BoxGeometry(1, 1, 1), false, 2.2);
    const debMat = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.4, flatShading: true });
    this.debris = new Particles(500, debMat, new THREE.BoxGeometry(1, 1, 1), true);
    this.debris.mesh.castShadow = true;
    this.group.add(this.sparks.mesh, this.debris.mesh);

    const sphereGeo = new THREE.IcosahedronGeometry(1, 1);
    this.spherePool = new Pool<THREE.Mesh>(() => {
      const m = new THREE.Mesh(sphereGeo, new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      this.group.add(m);
      return m;
    }, (m) => (m.visible = false));
    const ringGeo = new THREE.RingGeometry(0.85, 1, 40);
    ringGeo.rotateX(-Math.PI / 2);
    this.ringPool = new Pool<THREE.Mesh>(() => {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
      this.group.add(m);
      return m;
    }, (m) => (m.visible = false));
    const teleGeo = new THREE.CircleGeometry(1, 32);
    teleGeo.rotateX(-Math.PI / 2);
    this.telePool = new Pool<THREE.Mesh>(() => {
      const m = new THREE.Mesh(teleGeo, new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, depthWrite: false, opacity: 0.35 }));
      const rim = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      rim.position.y = 0.01;
      m.add(rim);
      this.group.add(m);
      return m;
    }, (m) => (m.visible = false));
    const beamGeo = new THREE.BoxGeometry(1, 1, 1);
    beamGeo.translate(0, 0, 0.5);
    this.beamPool = new Pool<THREE.Mesh>(() => {
      const m = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      this.group.add(m);
      return m;
    }, (m) => (m.visible = false));
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 18, 1.6);
      this.group.add(l);
      this.lights.push({ l, t: 0, dur: 1, i0: 0 });
    }
    this.numLayer = document.createElement('div');
    this.numLayer.className = 'dmg-layer';
    uiRoot.appendChild(this.numLayer);
    this.nums = new Pool<DmgNum>(() => {
      const el = document.createElement('div');
      el.className = 'dmg';
      this.numLayer.appendChild(el);
      return { el, pos: new THREE.Vector3(), t: 0, vx: 0 };
    }, (d) => (d.el.style.display = 'none'));
  }

  // ------------------------------------------------------------------ particle presets
  burst(p: THREE.Vector3, color: number, count: number, speed: number, size = 0.18, life = 0.5, gravity = 10, up = 0.4) {
    _c.setHex(color);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const y = rand(-0.3, 1) + up;
      const s = speed * rand(0.35, 1);
      this.sparks.emit(p.x, p.y, p.z, Math.cos(a) * s, y * s, Math.sin(a) * s, life * rand(0.6, 1.2), size * rand(0.6, 1.3), _c, gravity, 1.5);
    }
  }
  directional(p: THREE.Vector3, dir: THREE.Vector3, color: number, count: number, speed: number, spread = 0.5, size = 0.15, life = 0.35) {
    _c.setHex(color);
    for (let i = 0; i < count; i++) {
      const s = speed * rand(0.4, 1);
      this.sparks.emit(
        p.x, p.y, p.z,
        (dir.x + rand(-spread, spread)) * s, (dir.y + rand(-spread, spread) + 0.2) * s, (dir.z + rand(-spread, spread)) * s,
        life * rand(0.6, 1.2), size, _c, 14, 2,
      );
    }
  }
  chunks(p: THREE.Vector3, color: number, count: number, speed: number, size = 0.35) {
    for (let i = 0; i < count; i++) {
      _c.setHex(color).multiplyScalar(rand(0.6, 1.1));
      const a = Math.random() * Math.PI * 2;
      const s = speed * rand(0.4, 1);
      this.debris.emit(p.x, p.y, p.z, Math.cos(a) * s, rand(0.5, 1.4) * s, Math.sin(a) * s, rand(1, 1.8), size * rand(0.5, 1.4), _c, 22, 0.5);
    }
  }
  smoke(p: THREE.Vector3, count: number, size = 1.2, color = 0x3a3a3a) {
    for (let i = 0; i < count; i++) {
      _c.setHex(color).multiplyScalar(rand(0.7, 1.2));
      this.debris.emit(p.x + rand(-1, 1), p.y + rand(0, 1), p.z + rand(-1, 1), rand(-1.5, 1.5), rand(1.5, 4), rand(-1.5, 1.5), rand(0.8, 1.5), size * rand(0.6, 1.3), _c, -1, 1.2);
    }
  }
  trail(p: THREE.Vector3, color: number, size = 0.18, life = 0.3) {
    _c.setHex(color);
    this.sparks.emit(p.x, p.y, p.z, rand(-0.5, 0.5), rand(-0.5, 0.5), rand(-0.5, 0.5), life, size, _c, 0, 0);
  }

  // ------------------------------------------------------------------ meshes
  flash(p: THREE.Vector3, color: number, r0: number, r1: number, dur: number) {
    const m = this.spherePool.acquire();
    m.visible = true;
    m.position.copy(p);
    (m.material as THREE.MeshBasicMaterial).color.setHex(color).multiplyScalar(1.3);
    this.flashes.push({ mesh: m, t: 0, dur, r0, r1, kind: 'sphere' });
  }
  ring(p: THREE.Vector3, color: number, r0: number, r1: number, dur: number, y = 0.15) {
    const m = this.ringPool.acquire();
    m.visible = true;
    m.position.set(p.x, y, p.z);
    (m.material as THREE.MeshBasicMaterial).color.setHex(color).multiplyScalar(2);
    this.flashes.push({ mesh: m, t: 0, dur, r0, r1, kind: 'ring' });
  }
  /** Ground warning circle that fills up over `dur` seconds. */
  telegraph(x: number, z: number, r: number, dur: number, color = 0xff3030) {
    const m = this.telePool.acquire();
    m.visible = true;
    m.position.set(x, 0.06, z);
    m.scale.setScalar(r);
    (m.material as THREE.MeshBasicMaterial).color.setHex(color);
    ((m.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setHex(color).multiplyScalar(1.6);
    this.flashes.push({ mesh: m, t: 0, dur, r0: r, r1: r, kind: 'tele' });
  }
  /** Straight glowing beam between two points, lasting dur seconds (width shrinks). */
  beam(a: THREE.Vector3, b: THREE.Vector3, color: number, width: number, dur: number) {
    const m = this.beamPool.acquire();
    m.visible = true;
    m.position.copy(a);
    m.lookAt(b);
    m.scale.set(width, width, a.distanceTo(b));
    (m.material as THREE.MeshBasicMaterial).color.setHex(color).multiplyScalar(2);
    (m.material as THREE.MeshBasicMaterial).opacity = 1;
    this.flashes.push({ mesh: m, t: 0, dur, r0: width, r1: 0, kind: 'beam' });
  }
  light(p: THREE.Vector3, color: number, intensity: number, dur: number) {
    let best = this.lights[0];
    for (const l of this.lights) if (l.t >= l.dur || l.l.intensity < best.l.intensity) best = l;
    best.l.position.copy(p);
    best.l.position.y += 1.5;
    best.l.color.setHex(color);
    best.i0 = intensity;
    best.l.intensity = intensity;
    best.t = 0;
    best.dur = dur;
  }

  explosion(p: THREE.Vector3, radius: number, color = 0xff8a30) {
    this.flash(p, color, radius * 0.25, radius * 0.85, 0.22);
    this.flash(p, 0xffffff, radius * 0.15, radius * 0.45, 0.1);
    this.ring(p, color, radius * 0.4, radius * 1.6, 0.45);
    this.burst(p, color, Math.round(18 + radius * 6), 10 + radius * 3, 0.28, 0.7, 12, 0.6);
    this.burst(p, 0xffe080, 10, 6 + radius * 2, 0.2, 0.4, 0, 0.3);
    this.chunks(p, 0x3a3d45, Math.round(4 + radius * 1.5), 8 + radius);
    this.smoke(p, Math.round(3 + radius), radius * 0.5);
    this.light(p, color, 6 + radius * 2, 0.45);
    this.onShake?.(Math.min(0.7, 0.12 + radius * 0.07));
  }

  // ------------------------------------------------------------------ damage numbers
  number(p: THREE.Vector3, value: number | string, kind: 'normal' | 'crit' | 'player' | 'heal' | 'info' = 'normal') {
    if (this.nums.active.length > 40) this.nums.release(this.nums.active[0]);
    const d = this.nums.acquire();
    d.pos.copy(p);
    d.t = 0;
    d.vx = rand(-1, 1);
    d.el.textContent = typeof value === 'number' ? String(Math.round(value)) : value;
    d.el.className = 'dmg ' + kind;
    d.el.style.display = 'block';
  }

  update(dt: number, realDt: number) {
    this.sparks.update(dt);
    this.debris.update(dt);
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.t += f.kind === 'tele' ? realDt : dt;
      const k = Math.min(1, f.t / f.dur);
      const mat = f.mesh.material as THREE.MeshBasicMaterial;
      if (f.kind === 'sphere' || f.kind === 'ring') {
        f.mesh.scale.setScalar(f.r0 + (f.r1 - f.r0) * (1 - (1 - k) * (1 - k)));
        mat.opacity = f.kind === 'sphere' ? (1 - k) * (1 - k) * 0.85 : 1 - k;
      } else if (f.kind === 'tele') {
        mat.opacity = 0.15 + 0.35 * k;
        const inner = f.mesh.children[0] as THREE.Mesh;
        inner.scale.setScalar(Math.max(0.05, k));
      } else if (f.kind === 'beam') {
        const w = f.r0 * (1 - k);
        f.mesh.scale.x = f.mesh.scale.y = Math.max(0.01, w);
        mat.opacity = 1 - k * 0.6;
      }
      if (k >= 1) {
        this.flashes.splice(i, 1);
        if (f.kind === 'sphere') this.spherePool.release(f.mesh);
        else if (f.kind === 'ring') this.ringPool.release(f.mesh);
        else if (f.kind === 'tele') this.telePool.release(f.mesh);
        else this.beamPool.release(f.mesh);
      }
    }
    for (const l of this.lights) {
      if (l.t < l.dur) {
        l.t += dt;
        l.l.intensity = l.i0 * Math.max(0, 1 - l.t / l.dur);
      } else l.l.intensity = 0;
    }
    // numbers: float up, project to screen
    const w = window.innerWidth, h = window.innerHeight;
    for (let i = this.nums.active.length - 1; i >= 0; i--) {
      const d = this.nums.active[i];
      d.t += realDt;
      if (d.t > 0.9) {
        this.nums.release(d);
        continue;
      }
      d.pos.y += realDt * 2.2;
      d.pos.x += d.vx * realDt;
      this.tmpV.copy(d.pos).project(this.camera);
      if (this.tmpV.z > 1) {
        d.el.style.display = 'none';
        continue;
      }
      d.el.style.display = 'block';
      const sc = d.t < 0.12 ? 0.6 + d.t * 5 : 1;
      d.el.style.transform = `translate(${((this.tmpV.x + 1) / 2) * w}px, ${((1 - this.tmpV.y) / 2) * h}px) translate(-50%,-50%) scale(${sc})`;
      d.el.style.opacity = String(Math.min(1, (0.9 - d.t) * 4));
    }
  }

  clear() {
    this.sparks.clear();
    this.debris.clear();
    for (const f of this.flashes) f.mesh.visible = false;
    this.flashes.length = 0;
    this.spherePool.releaseAll();
    this.ringPool.releaseAll();
    this.telePool.releaseAll();
    this.beamPool.releaseAll();
    this.nums.releaseAll();
    for (const l of this.lights) {
      l.t = l.dur;
      l.l.intensity = 0;
    }
  }
}
