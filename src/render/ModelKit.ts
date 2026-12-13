import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, easeInOutCubic } from '../core/math';

/**
 * ModelKit: low-poly robots built from primitives.
 *
 * A model is a list of *segments*. Each segment is a group of primitives that move together
 * (a leg, an arm, the torso, a wheel...). All primitives of a segment are merged into ONE
 * vertex-coloured lit mesh + ONE glowing (bloom) mesh, so a full robot is only ~10–14 draw calls.
 *
 * Every segment has a robot pose and a vehicle pose. `morph` (0 = robot, 1 = vehicle) blends
 * between them with per-segment stagger delays, an arc "lift", and quaternion slerp — the
 * transformation animation.
 */
export type V3 = [number, number, number];
export type Channel = 'legL' | 'legR' | 'armL' | 'armR' | 'head' | 'torso';

export interface Prim {
  /**
   * box: [w,h,d] chamfered armour plate (bevel edges are darkened = panel gaps)
   * flat: [w,h,d] sharp box (thin strips, glow seams)
   * wedge: [w,h,d] box whose top face is scaled by `k` (x) and shifted by `kz` (z): shoulder plates, fins, noses
   * cyl: [rTop,rBottom,h] · cone: [r,h,-] · sph: [r,detail,-]
   */
  t: 'box' | 'flat' | 'wedge' | 'cyl' | 'cone' | 'sph';
  /** wedge: top width factor (0..1+), and top z shift. */
  k?: number;
  kz?: number;
  s: V3;
  p?: V3;
  r?: V3;
  c: number;
  /** Glow intensity (>0 makes it an emissive bloom part). */
  g?: number;
  seg?: number;
}
export interface Pose {
  p: V3;
  r?: V3;
  s?: number;
}
export interface SegDef {
  name: string;
  prims: Prim[];
  robot: Pose;
  vehicle?: Pose;
  /** 0..0.35 stagger delay in the transform. */
  delay?: number;
  /** Animation channel: rotates around `joint` (robot space) in robot mode. */
  ch?: Channel;
  joint?: V3;
  /** Upper-body bob while walking. */
  upper?: boolean;
  wheel?: boolean;
}
export interface ModelDef {
  segs: SegDef[];
  /** Approx robot height before scale (for UI framing / hit boxes). */
  height: number;
}

const MAX_DELAY = 0.35;
const tmpQ = new THREE.Quaternion();
const tmpQ2 = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpP = new THREE.Vector3();
const tmpJ = new THREE.Vector3();
const AXIS_X = new THREE.Vector3(1, 0, 0);

/** Shared materials: all robots share programs; per-model clones only change uniforms. */
const baseBody = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, metalness: 0.45, roughness: 0.48 });
const baseGlow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });

/** Box with chamfered edges (one bevel step): reads as a machined armour plate under flat shading. */
function chamferBox(w: number, h: number, d: number): THREE.BufferGeometry {
  const m = Math.min(w, h, d);
  const bv = Math.min(0.07, m * 0.2);
  if (bv < 0.012 || w - 2 * bv <= 0.002 || h - 2 * bv <= 0.002 || d - 2 * bv <= 0.002) return new THREE.BoxGeometry(w, h, d);
  const sw = w / 2 - bv, sh = h / 2 - bv;
  const shape = new THREE.Shape([new THREE.Vector2(-sw, -sh), new THREE.Vector2(sw, -sh), new THREE.Vector2(sw, sh), new THREE.Vector2(-sw, sh)]);
  const g = new THREE.ExtrudeGeometry(shape, { depth: d - 2 * bv, bevelEnabled: true, bevelThickness: bv, bevelSize: bv, bevelSegments: 1, curveSegments: 1 });
  g.translate(0, 0, -(d - 2 * bv) / 2);
  return g;
}

function wedgeBox(w: number, h: number, d: number, k: number, kz: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) > 0) {
      pos.setX(i, pos.getX(i) * k);
      pos.setZ(i, pos.getZ(i) + kz);
    }
  }
  return g;
}

function primGeometry(pr: Prim): THREE.BufferGeometry {
  const [a, b, c] = pr.s;
  let g: THREE.BufferGeometry;
  switch (pr.t) {
    case 'box':
      g = pr.g ? new THREE.BoxGeometry(a, b, c) : chamferBox(a, b, c);
      break;
    case 'flat':
      g = new THREE.BoxGeometry(a, b, c);
      break;
    case 'wedge':
      g = wedgeBox(a, b, c, pr.k ?? 0.6, pr.kz ?? 0);
      break;
    case 'cyl':
      g = new THREE.CylinderGeometry(a, b, c, pr.seg ?? 8);
      break;
    case 'cone':
      g = new THREE.ConeGeometry(a, b, pr.seg ?? 8);
      break;
    case 'sph':
      g = new THREE.IcosahedronGeometry(a, Math.round(b));
      break;
  }
  const ng = g.index ? g.toNonIndexed() : g;
  if (ng !== g) g.dispose();
  ng.deleteAttribute('uv');
  const col = new THREE.Color(pr.c);
  const k = pr.g ? pr.g * 0.62 : 1;
  const n = ng.getAttribute('position').count;
  const arr = new Float32Array(n * 3);
  // Panel gaps: on chamfered plates, the diagonal bevel faces are darkened so every plate reads as a
  // separate piece of armour with a dark seam around it.
  const seam = pr.t === 'box' && !pr.g;
  let nrm: THREE.BufferAttribute | null = null;
  if (seam) {
    ng.computeVertexNormals();
    nrm = ng.getAttribute('normal') as THREE.BufferAttribute;
  }
  for (let i = 0; i < n; i++) {
    let kk = k;
    if (nrm) {
      const mx = Math.max(Math.abs(nrm.getX(i)), Math.abs(nrm.getY(i)), Math.abs(nrm.getZ(i)));
      if (mx < 0.97) kk *= 0.42;
    }
    arr[i * 3] = col.r * kk;
    arr[i * 3 + 1] = col.g * kk;
    arr[i * 3 + 2] = col.b * kk;
  }
  ng.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(pr.r ?? [0, 0, 0])));
  m.compose(new THREE.Vector3(...(pr.p ?? [0, 0, 0])), q, new THREE.Vector3(1, 1, 1));
  ng.applyMatrix4(m);
  return ng;
}

interface BuiltSeg {
  body?: THREE.BufferGeometry;
  glow?: THREE.BufferGeometry;
}
const geoCache = new WeakMap<ModelDef, BuiltSeg[]>();

function buildGeometries(def: ModelDef): BuiltSeg[] {
  let cached = geoCache.get(def);
  if (cached) return cached;
  cached = def.segs.map((s) => {
    const bodies = s.prims.filter((p) => !p.g).map(primGeometry);
    const glows = s.prims.filter((p) => !!p.g).map(primGeometry);
    const out: BuiltSeg = {};
    if (bodies.length) out.body = mergeGeometries(bodies) ?? undefined;
    if (glows.length) out.glow = mergeGeometries(glows) ?? undefined;
    bodies.forEach((g) => g.dispose());
    glows.forEach((g) => g.dispose());
    return out;
  });
  geoCache.set(def, cached);
  return cached;
}

interface SegRuntime {
  def: SegDef;
  pivot: THREE.Object3D;
  rp: THREE.Vector3;
  rq: THREE.Quaternion;
  rs: number;
  vp: THREE.Vector3;
  vq: THREE.Quaternion;
  vs: number;
  joint: THREE.Vector3;
}

export class RobotModel {
  readonly root = new THREE.Group();
  /** Inner group for tilts, rolls, banking without touching entity transform. */
  readonly inner = new THREE.Group();
  readonly bodyMat: THREE.MeshStandardMaterial;
  readonly glowMat: THREE.MeshBasicMaterial;
  private segs: SegRuntime[] = [];
  private meshes: THREE.Mesh[] = [];
  morph = 0;
  bob = 0;
  wheelSpin = 0;
  readonly ch: Record<Channel, THREE.Euler> = {
    legL: new THREE.Euler(0, 0, 0, 'YXZ'),
    legR: new THREE.Euler(0, 0, 0, 'YXZ'),
    armL: new THREE.Euler(0, 0, 0, 'YXZ'),
    armR: new THREE.Euler(0, 0, 0, 'YXZ'),
    head: new THREE.Euler(0, 0, 0, 'YXZ'),
    torso: new THREE.Euler(0, 0, 0, 'YXZ'),
  };
  private flashT = 0;

  constructor(readonly def: ModelDef, scale = 1, castShadow = true) {
    this.bodyMat = baseBody.clone();
    this.glowMat = baseGlow.clone();
    this.root.add(this.inner);
    this.inner.scale.setScalar(scale);
    const geos = buildGeometries(def);
    def.segs.forEach((s, i) => {
      const pivot = new THREE.Object3D();
      const g = geos[i];
      if (g.body) {
        const m = new THREE.Mesh(g.body, this.bodyMat);
        m.castShadow = castShadow;
        m.receiveShadow = false;
        pivot.add(m);
        this.meshes.push(m);
      }
      if (g.glow) {
        const m = new THREE.Mesh(g.glow, this.glowMat);
        pivot.add(m);
        this.meshes.push(m);
      }
      this.inner.add(pivot);
      const v = s.vehicle ?? s.robot;
      this.segs.push({
        def: s,
        pivot,
        rp: new THREE.Vector3(...s.robot.p),
        rq: new THREE.Quaternion().setFromEuler(new THREE.Euler(...(s.robot.r ?? [0, 0, 0]))),
        rs: s.robot.s ?? 1,
        vp: new THREE.Vector3(...v.p),
        vq: new THREE.Quaternion().setFromEuler(new THREE.Euler(...(v.r ?? [0, 0, 0]))),
        vs: v.s ?? 1,
        joint: new THREE.Vector3(...(s.joint ?? s.robot.p)),
      });
    });
    this.update(0);
  }

  /** Brief white hit flash. */
  flash(t = 0.1) {
    this.flashT = Math.max(this.flashT, t);
  }

  setOpacity(o: number) {
    const tr = o < 0.999;
    if (this.bodyMat.transparent !== tr) {
      this.bodyMat.transparent = tr;
      this.glowMat.transparent = tr;
      this.bodyMat.needsUpdate = true;
      this.glowMat.needsUpdate = true;
    }
    this.bodyMat.opacity = o;
    this.glowMat.opacity = o;
    for (const m of this.meshes) m.castShadow = o > 0.5;
  }

  private tint = new THREE.Color(0, 0, 0);
  setTint(hex: number, amount: number) {
    this.tint.setHex(hex).multiplyScalar(amount);
    if (this.flashT <= 0) this.bodyMat.emissive.copy(this.tint);
  }

  resetPose() {
    for (const k of Object.keys(this.ch) as Channel[]) this.ch[k].set(0, 0, 0);
    this.bob = 0;
    this.inner.rotation.set(0, 0, 0);
    this.inner.position.set(0, 0, 0);
  }

  update(dt: number) {
    if (this.flashT > 0) {
      this.flashT -= dt;
      this.bodyMat.emissive.setRGB(1.6, 1.6, 1.6);
      if (this.flashT <= 0) this.bodyMat.emissive.copy(this.tint);
    }
    const g = this.morph;
    for (const s of this.segs) {
      const d = s.def.delay ?? 0;
      const local = easeInOutCubic(clamp((g - d) / (1 - MAX_DELAY), 0, 1));
      tmpP.copy(s.rp);
      tmpQ.copy(s.rq);
      if (s.def.ch && local < 1) {
        const e = this.ch[s.def.ch];
        if (e.x !== 0 || e.y !== 0 || e.z !== 0) {
          tmpQ2.setFromEuler(e);
          tmpJ.copy(s.joint);
          tmpP.sub(tmpJ).applyQuaternion(tmpQ2).add(tmpJ);
          tmpQ.premultiply(tmpQ2);
        }
      }
      if (s.def.upper) tmpP.y += this.bob;
      const pv = s.pivot;
      pv.position.lerpVectors(tmpP, s.vp, local);
      if (local > 0 && local < 1) pv.position.y += Math.sin(local * Math.PI) * 0.45;
      pv.quaternion.slerpQuaternions(tmpQ, s.vq, local);
      if (local > 0 && local < 1) {
        // extra flourish spin mid-transform
        tmpE.set(0, Math.sin(local * Math.PI) * 0.6 * (d > 0.15 ? 1 : -1), 0);
        tmpQ2.setFromEuler(tmpE);
        pv.quaternion.premultiply(tmpQ2);
      }
      if (s.def.wheel && this.wheelSpin !== 0) {
        tmpQ2.setFromAxisAngle(AXIS_X, this.wheelSpin);
        pv.quaternion.multiply(tmpQ2);
      }
      const sc = s.rs + (s.vs - s.rs) * local;
      pv.visible = sc > 0.02;
      pv.scale.setScalar(Math.max(sc, 0.001));
    }
  }

  dispose() {
    this.bodyMat.dispose();
    this.glowMat.dispose();
    this.root.removeFromParent();
  }
}

// ---------- Helpers for building model definitions ----------
export const box = (s: V3, p: V3, c: number, g?: number, r?: V3): Prim => ({ t: 'box', s, p, c, g, r });
/** Sharp-edged box (thin strips, trims). */
export const flat = (s: V3, p: V3, c: number, g?: number, r?: V3): Prim => ({ t: 'flat', s, p, c, g, r });
/** Tapered block: top face is `k` × as wide and shifted `kz` along z. */
export const wedge = (s: V3, p: V3, c: number, k = 0.6, kz = 0, r?: V3, g?: number): Prim => ({ t: 'wedge', s, p, c, k, kz, r, g });
export const cyl = (s: V3, p: V3, c: number, g?: number, r?: V3, seg?: number): Prim => ({ t: 'cyl', s, p, c, g, r, seg });
export const cone = (r: number, h: number, p: V3, c: number, g?: number, rot?: V3, seg?: number): Prim => ({
  t: 'cone',
  s: [r, h, 0],
  p,
  c,
  g,
  r: rot,
  seg,
});
export const sph = (r: number, p: V3, c: number, g?: number, detail = 0): Prim => ({ t: 'sph', s: [r, detail, 0], p, c, g });
