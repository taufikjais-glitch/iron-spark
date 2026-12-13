import * as THREE from 'three';
import { Rng } from '../core/Rng';
import type { BiomeDef } from '../data/biomes';

export interface AABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  h: number;
}
export interface Circle {
  x: number;
  z: number;
  r: number;
}

const CELL = 10;
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Color();

/**
 * Seeded arena: flat ground, instanced obstacles (one InstancedMesh per prop kind),
 * hazards and a spatial hash of AABB colliders.
 */
export class World {
  readonly group = new THREE.Group();
  readonly half: number;
  readonly boxes: AABB[] = [];
  readonly lava: Circle[] = [];
  private grid = new Map<number, number[]>();
  private ambient?: THREE.Points;
  private lavaMat?: THREE.MeshBasicMaterial;
  private t = 0;

  constructor(readonly size: number, readonly biome: BiomeDef, seed: number, clear: Circle[]) {
    this.half = size / 2;
    const rng = new Rng(seed);
    this.buildGround(rng);
    this.buildObstacles(rng, clear);
    this.buildBorder(rng);
    this.buildSkyline(rng);
    this.buildAmbient();
    for (let i = 0; i < this.boxes.length; i++) this.index(i);
  }

  // ------------------------------------------------------------------ generation
  private buildGround(rng: Rng) {
    const S = this.size + 160;
    const seg = 64;
    const g = new THREE.PlaneGeometry(S, S, seg, seg);
    g.rotateX(-Math.PI / 2);
    const pos = g.getAttribute('position');
    const cols = new Float32Array(pos.count * 3);
    const a = new THREE.Color(this.biome.groundA), b = new THREE.Color(this.biome.groundB);
    const tile = this.biome.id === 'space' || this.biome.id === 'city';
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      let t = rng.next() * 0.6 + 0.5 * Math.sin(x * 0.05) * Math.cos(z * 0.06);
      if (tile && (Math.round(x / 6) + Math.round(z / 6)) % 2 === 0) t += 0.35;
      _c.copy(a).lerp(b, THREE.MathUtils.clamp(t, 0, 1));
      const outside = Math.abs(x) > this.half + 4 || Math.abs(z) > this.half + 4;
      if (outside) _c.multiplyScalar(0.7);
      cols[i * 3] = _c.r;
      cols[i * 3 + 1] = _c.g;
      cols[i * 3 + 2] = _c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.05, flatShading: true }));
    m.receiveShadow = true;
    this.group.add(m);
  }

  private buildObstacles(rng: Rng, clear: Circle[]) {
    const B = this.biome;
    const area = (this.size * this.size) / 10000;
    const nBlocks = Math.round(18 * area * B.blockDensity);
    const nPillars = Math.round(22 * area * B.pillarDensity);
    const nCrates = Math.round(10 * area);
    const lim = this.half - 8;
    const free = (x: number, z: number, r: number) => {
      for (const c of clear) if ((x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + r) ** 2) return false;
      for (const bx of this.boxes)
        if (x + r > bx.minX - 3 && x - r < bx.maxX + 3 && z + r > bx.minZ - 3 && z - r < bx.maxZ + 3) return false;
      return true;
    };
    const blocks: { x: number; z: number; w: number; d: number; h: number; c: number; rot: number }[] = [];
    const tryPlace = (n: number, mk: () => { w: number; d: number; h: number }, colors: number[]) => {
      for (let i = 0, tries = 0; i < n && tries < n * 30; tries++) {
        const { w, d, h } = mk();
        const x = rng.range(-lim, lim), z = rng.range(-lim, lim);
        const r = Math.max(w, d) / 2;
        if (!free(x, z, r)) continue;
        this.boxes.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, h });
        blocks.push({ x, z, w, d, h, c: rng.pick(colors), rot: 0 });
        i++;
      }
    };
    tryPlace(nBlocks, () => ({ w: rng.range(6, 16), d: rng.range(6, 16), h: rng.range(B.blockHeight[0], B.blockHeight[1]) }), B.blockColors);
    const nBlockOnly = blocks.length;
    tryPlace(nCrates, () => ({ w: rng.range(2.2, 3.5), d: rng.range(2.2, 3.5), h: rng.range(1.2, 2.2) }), B.pillarColors);

    // Blocks + crates → one instanced mesh
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    boxGeo.translate(0, 0.5, 0);
    const blockMesh = new THREE.InstancedMesh(boxGeo, new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0.15, flatShading: true }), blocks.length || 1);
    blockMesh.count = blocks.length;
    blocks.forEach((b, i) => {
      _m.compose(_p.set(b.x, 0, b.z), _q.identity(), _s.set(b.w, b.h, b.d));
      blockMesh.setMatrixAt(i, _m);
      blockMesh.setColorAt(i, _c.setHex(b.c).multiplyScalar(rng.range(0.85, 1.1)));
    });
    blockMesh.castShadow = blockMesh.receiveShadow = true;
    this.group.add(blockMesh);

    // Glowing accents on big blocks: window strips / light bars / crystals
    const accents: THREE.Matrix4[] = [];
    for (let i = 0; i < nBlockOnly; i++) {
      const b = blocks[i];
      const rows = Math.max(1, Math.floor(b.h / 4));
      for (let r = 0; r < rows; r++) {
        if (!rng.chance(0.7)) continue;
        const y = 2 + r * 4 + rng.range(-0.3, 0.3);
        const side = rng.int(0, 3);
        const m = new THREE.Matrix4();
        const len = (side < 2 ? b.w : b.d) * rng.range(0.4, 0.85);
        if (side === 0) m.compose(_p.set(b.x, y, b.z + b.d / 2 + 0.05), _q.identity(), _s.set(len, 0.35, 0.1));
        else if (side === 1) m.compose(_p.set(b.x, y, b.z - b.d / 2 - 0.05), _q.identity(), _s.set(len, 0.35, 0.1));
        else if (side === 2) m.compose(_p.set(b.x + b.w / 2 + 0.05, y, b.z), _q.identity(), _s.set(0.1, 0.35, len));
        else m.compose(_p.set(b.x - b.w / 2 - 0.05, y, b.z), _q.identity(), _s.set(0.1, 0.35, len));
        accents.push(m);
      }
    }
    if (accents.length) {
      const ac = new THREE.Color(B.accent).multiplyScalar(1.8);
      const am = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: ac, toneMapped: false }), accents.length);
      accents.forEach((m, i) => am.setMatrixAt(i, m));
      this.group.add(am);
    }

    // Pillars (rocks / tanks / crystals / pylons) — round colliders approximated as square AABBs
    const pillars: { x: number; z: number; r: number; h: number; c: number }[] = [];
    for (let i = 0, tries = 0; i < nPillars && tries < nPillars * 30; tries++) {
      const r = rng.range(1, 2.6), h = rng.range(2.5, 9);
      const x = rng.range(-lim, lim), z = rng.range(-lim, lim);
      if (!free(x, z, r)) continue;
      const k = r * 0.85;
      this.boxes.push({ minX: x - k, maxX: x + k, minZ: z - k, maxZ: z + k, h });
      pillars.push({ x, z, r, h, c: rng.pick(B.pillarColors) });
      i++;
    }
    const crystal = B.id === 'ice';
    const pGeo = crystal ? new THREE.ConeGeometry(1, 1, 5) : new THREE.CylinderGeometry(0.8, 1, 1, 7);
    pGeo.translate(0, 0.5, 0);
    const pm = new THREE.InstancedMesh(
      pGeo,
      new THREE.MeshStandardMaterial({ roughness: crystal ? 0.15 : 0.85, metalness: crystal ? 0.3 : 0.1, flatShading: true }),
      pillars.length || 1,
    );
    pm.count = pillars.length;
    pillars.forEach((p, i) => {
      _q.setFromEuler(new THREE.Euler(0, rng.range(0, 6.28), 0));
      _m.compose(_p.set(p.x, 0, p.z), _q, _s.set(p.r, p.h, p.r));
      pm.setMatrixAt(i, _m);
      pm.setColorAt(i, _c.setHex(p.c));
    });
    pm.castShadow = pm.receiveShadow = true;
    this.group.add(pm);

    // Small non-colliding debris for detail
    const nDeb = Math.round(80 * area);
    const dm = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 }), nDeb);
    for (let i = 0; i < nDeb; i++) {
      const s = rng.range(0.2, 0.7);
      _q.setFromEuler(new THREE.Euler(rng.range(0, 3), rng.range(0, 3), 0));
      _m.compose(_p.set(rng.range(-lim, lim), s * 0.3, rng.range(-lim, lim)), _q, _s.set(s, s * 0.6, s));
      dm.setMatrixAt(i, _m);
      dm.setColorAt(i, _c.setHex(rng.pick(B.pillarColors)).multiplyScalar(0.8));
    }
    dm.receiveShadow = true;
    this.group.add(dm);

    // Lava pools (volcanic hazard)
    if (B.hazard === 'lava') {
      const n = Math.round(7 * area);
      for (let i = 0, tries = 0; i < n && tries < 200; tries++) {
        const r = rng.range(3, 7), x = rng.range(-lim, lim), z = rng.range(-lim, lim);
        if (!free(x, z, r + 2)) continue;
        this.lava.push({ x, z, r });
        i++;
      }
      this.lavaMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(B.accent).multiplyScalar(2), toneMapped: false });
      const lm = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 0.1, 14), this.lavaMat, this.lava.length || 1);
      lm.count = this.lava.length;
      this.lava.forEach((l, i) => {
        _m.compose(_p.set(l.x, 0.04, l.z), _q.identity(), _s.set(l.r, 1, l.r));
        lm.setMatrixAt(i, _m);
      });
      this.group.add(lm);
    }
  }

  private buildBorder(rng: Rng) {
    const H = this.half;
    const wallH = 4;
    const segs: AABB[] = [
      { minX: -H - 2, maxX: H + 2, minZ: H, maxZ: H + 2, h: wallH },
      { minX: -H - 2, maxX: H + 2, minZ: -H - 2, maxZ: -H, h: wallH },
      { minX: H, maxX: H + 2, minZ: -H, maxZ: H, h: wallH },
      { minX: -H - 2, maxX: -H, minZ: -H, maxZ: H, h: wallH },
    ];
    for (const s of segs) this.boxes.push({ ...s, h: 999 });
    const g = new THREE.BoxGeometry(1, 1, 1);
    g.translate(0, 0.5, 0);
    const n = segs.length;
    const wm = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: this.biome.blockColors[0], flatShading: true, roughness: 0.8 }), n);
    segs.forEach((s, i) => {
      _m.compose(_p.set((s.minX + s.maxX) / 2, 0, (s.minZ + s.maxZ) / 2), _q.identity(), _s.set(s.maxX - s.minX, wallH * rng.range(0.9, 1.1), s.maxZ - s.minZ));
      wm.setMatrixAt(i, _m);
    });
    wm.receiveShadow = true;
    this.group.add(wm);
    // glowing energy fence on top of the walls
    const fm = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(this.biome.accent).multiplyScalar(1.5), toneMapped: false, transparent: true, opacity: 0.55 }),
      n,
    );
    segs.forEach((s, i) => {
      _m.compose(_p.set((s.minX + s.maxX) / 2, wallH + 0.6, (s.minZ + s.maxZ) / 2), _q.identity(), _s.set(s.maxX - s.minX, 0.15, s.maxZ - s.minZ));
      fm.setMatrixAt(i, _m);
    });
    this.group.add(fm);
  }

  /** Distant decorative structures outside the arena (no colliders). */
  private buildSkyline(rng: Rng) {
    const n = 70;
    const g = new THREE.BoxGeometry(1, 1, 1);
    g.translate(0, 0.5, 0);
    const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 }), n);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rng.range(-0.04, 0.04);
      const r = this.half + rng.range(20, 70);
      const h = rng.range(this.biome.blockHeight[0], this.biome.blockHeight[1] * 2.2);
      const w = rng.range(8, 22);
      _m.compose(_p.set(Math.cos(a) * r, 0, Math.sin(a) * r), _q.setFromEuler(new THREE.Euler(0, rng.range(0, 3), 0)), _s.set(w, h, w * rng.range(0.6, 1.3)));
      m.setMatrixAt(i, _m);
      m.setColorAt(i, _c.setHex(rng.pick(this.biome.blockColors)).multiplyScalar(0.7));
    }
    this.group.add(m);
  }

  private buildAmbient() {
    const n = this.biome.ambient === 'stars' ? 1500 : 700;
    const pos = new Float32Array(n * 3);
    const spread = this.biome.ambient === 'stars' ? 400 : 70;
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * spread;
      pos[i * 3 + 1] = this.biome.ambient === 'stars' ? 40 + Math.random() * 160 : Math.random() * 30;
      pos[i * 3 + 2] = (Math.random() - 0.5) * spread;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const col: Record<string, number> = { ash: 0x9a9a9a, dust: 0xffd8a0, snow: 0xffffff, embers: 0xff7a2a, stars: 0xffffff };
    const mat = new THREE.PointsMaterial({
      color: col[this.biome.ambient],
      size: this.biome.ambient === 'stars' ? 1.2 : this.biome.ambient === 'snow' ? 0.22 : 0.15,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      blending: this.biome.ambient === 'embers' ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.ambient = new THREE.Points(g, mat);
    this.ambient.frustumCulled = false;
    this.group.add(this.ambient);
  }

  update(dt: number, cx: number, cz: number) {
    this.t += dt;
    if (this.ambient) {
      const a = this.biome.ambient;
      if (a === 'stars') this.ambient.position.set(cx, 0, cz);
      else {
        const pos = this.ambient.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arr = pos.array as Float32Array;
        const fall = a === 'snow' ? 2 : a === 'embers' ? -1.5 : a === 'ash' ? 0.6 : 0.2;
        const wind = a === 'dust' ? 6 : 1;
        for (let i = 0; i < arr.length; i += 3) {
          arr[i] += wind * dt;
          arr[i + 1] -= fall * dt;
          if (arr[i + 1] < 0) arr[i + 1] += 30;
          if (arr[i + 1] > 30) arr[i + 1] -= 30;
          if (arr[i] > 35) arr[i] -= 70;
        }
        pos.needsUpdate = true;
        this.ambient.position.set(cx, 0, cz);
      }
    }
    if (this.lavaMat) {
      const k = 1.6 + Math.sin(this.t * 2.5) * 0.4;
      this.lavaMat.color.setHex(this.biome.accent).multiplyScalar(k);
    }
  }

  /** Add a solid axis-aligned box after generation (mission structures such as base walls). */
  addSolid(minX: number, maxX: number, minZ: number, maxZ: number, h: number) {
    this.boxes.push({ minX, maxX, minZ, maxZ, h });
    this.index(this.boxes.length - 1);
  }

  // ------------------------------------------------------------------ queries
  private index(i: number) {
    const b = this.boxes[i];
    for (let x = Math.floor(b.minX / CELL); x <= Math.floor(b.maxX / CELL); x++)
      for (let z = Math.floor(b.minZ / CELL); z <= Math.floor(b.maxZ / CELL); z++) {
        const k = (x + 512) * 1024 + (z + 512);
        let arr = this.grid.get(k);
        if (!arr) this.grid.set(k, (arr = []));
        arr.push(i);
      }
  }
  private stamp = 0;
  private marks: number[] = [];
  private near(x: number, z: number, r: number, out: number[]) {
    out.length = 0;
    this.stamp++;
    for (let gx = Math.floor((x - r) / CELL); gx <= Math.floor((x + r) / CELL); gx++)
      for (let gz = Math.floor((z - r) / CELL); gz <= Math.floor((z + r) / CELL); gz++) {
        const arr = this.grid.get((gx + 512) * 1024 + (gz + 512));
        if (!arr) continue;
        for (const i of arr) {
          if (this.marks[i] === this.stamp) continue;
          this.marks[i] = this.stamp;
          out.push(i);
        }
      }
    return out;
  }
  private tmp: number[] = [];

  /** Highest obstacle top under (x,z) that is at or below height y (+step). */
  groundAt(x: number, z: number, y: number, r = 0.5): number {
    let g = 0;
    for (const i of this.near(x, z, r, this.tmp)) {
      const b = this.boxes[i];
      if (b.h > 50) continue;
      if (x + r * 0.5 > b.minX && x - r * 0.5 < b.maxX && z + r * 0.5 > b.minZ && z - r * 0.5 < b.maxZ && b.h <= y + 0.35) g = Math.max(g, b.h);
    }
    return g;
  }

  /** Push a circle out of obstacles. Returns true if a collision happened. Writes into p. */
  collide(p: THREE.Vector3, r: number, normalOut?: THREE.Vector3): boolean {
    let hit = false;
    for (const i of this.near(p.x, p.z, r, this.tmp)) {
      const b = this.boxes[i];
      if (p.y >= b.h - 0.3) continue;
      const cx = Math.max(b.minX, Math.min(p.x, b.maxX));
      const cz = Math.max(b.minZ, Math.min(p.z, b.maxZ));
      let dx = p.x - cx, dz = p.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        dx /= d;
        dz /= d;
        p.x = cx + dx * r;
        p.z = cz + dz * r;
      } else {
        // centre inside the box: push out along the smallest penetration axis
        const pl = p.x - b.minX, pr = b.maxX - p.x, pb = p.z - b.minZ, pf = b.maxZ - p.z;
        const m = Math.min(pl, pr, pb, pf);
        dx = dz = 0;
        if (m === pl) (p.x = b.minX - r), (dx = -1);
        else if (m === pr) (p.x = b.maxX + r), (dx = 1);
        else if (m === pb) (p.z = b.minZ - r), (dz = -1);
        else (p.z = b.maxZ + r), (dz = 1);
      }
      normalOut?.set(dx, 0, dz);
      hit = true;
    }
    const lim = this.half - r;
    if (p.x > lim) (p.x = lim), normalOut?.set(-1, 0, 0), (hit = true);
    if (p.x < -lim) (p.x = -lim), normalOut?.set(1, 0, 0), (hit = true);
    if (p.z > lim) (p.z = lim), normalOut?.set(0, 0, -1), (hit = true);
    if (p.z < -lim) (p.z = -lim), normalOut?.set(0, 0, 1), (hit = true);
    return hit;
  }

  /** Ray vs obstacle AABBs (3D slab test). Returns hit distance or maxDist. */
  raycast(o: THREE.Vector3, d: THREE.Vector3, maxDist: number): number {
    let best = maxDist;
    const midX = o.x + d.x * maxDist * 0.5, midZ = o.z + d.z * maxDist * 0.5;
    for (const i of this.near(midX, midZ, maxDist * 0.5 + 1, this.tmp)) {
      const b = this.boxes[i];
      const h = Math.min(b.h, 200);
      let tmin = 0, tmax = best;
      const axes: [number, number, number, number][] = [
        [o.x, d.x, b.minX, b.maxX],
        [o.y, d.y, 0, h],
        [o.z, d.z, b.minZ, b.maxZ],
      ];
      let ok = true;
      for (const [oo, dd, mn, mx] of axes) {
        if (Math.abs(dd) < 1e-8) {
          if (oo < mn || oo > mx) {
            ok = false;
            break;
          }
        } else {
          let t1 = (mn - oo) / dd, t2 = (mx - oo) / dd;
          if (t1 > t2) [t1, t2] = [t2, t1];
          tmin = Math.max(tmin, t1);
          tmax = Math.min(tmax, t2);
          if (tmin > tmax) {
            ok = false;
            break;
          }
        }
      }
      if (ok && tmin < best) best = tmin;
    }
    return best;
  }

  private _o = new THREE.Vector3();
  private _d = new THREE.Vector3();
  /** Line of sight between two points (at chest height). */
  los(ax: number, az: number, bx: number, bz: number, y = 1.5): boolean {
    this._o.set(ax, y, az);
    this._d.set(bx - ax, 0, bz - az);
    const len = this._d.length();
    if (len < 0.01) return true;
    this._d.divideScalar(len);
    return this.raycast(this._o, this._d, len) >= len - 0.01;
  }

  inLava(x: number, z: number): boolean {
    for (const l of this.lava) if ((x - l.x) ** 2 + (z - l.z) ** 2 < l.r * l.r) return true;
    return false;
  }

  /** Find a free spot near (x,z). */
  findFree(x: number, z: number, r: number, rng: () => number = Math.random): THREE.Vector3 {
    const p = new THREE.Vector3(x, 0, z);
    for (let i = 0; i < 30; i++) {
      const q = p.clone();
      if (!this.collide(q, r) && !this.inLava(q.x, q.z)) return q;
      p.x = x + (rng() - 0.5) * (6 + i * 2);
      p.z = z + (rng() - 0.5) * (6 + i * 2);
    }
    this.collide(p, r);
    return p;
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    this.group.removeFromParent();
  }
}
