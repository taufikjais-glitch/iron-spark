import * as THREE from 'three';
import { heroById } from '../data/heroes';
import { RobotModel, type ModelDef } from './ModelKit';
import { TRANSFORM_TIME } from '../entities/Player';
import { vexorModel } from './bossModels';

export type ShowMode = 'hangar' | 'title';

/**
 * Menu backdrop. 'hangar': the selected hero rotates on a glowing hex platform over a starfield and
 * transforms back and forth. 'title': split key art — a Vanguard hero lit warm on the left facing
 * Warlord Vexor lit violet on the right.
 */
export class Showroom {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(38, 1, 0.1, 500);
  private model: RobotModel | null = null;
  private foe: RobotModel | null = null;
  private heroId = '';
  private t = 0;
  private morphT = 0;
  private target = 0;
  private ring: THREE.Mesh;
  private ring2: THREE.Mesh;
  private stars: THREE.Points;
  private plat = new THREE.Group();
  private warm: THREE.DirectionalLight;
  private violet: THREE.DirectionalLight;
  private beam: THREE.Mesh;
  mode: ShowMode = 'hangar';
  /** Horizontal framing: -1 = hero on the left, 0 = centred, 1 = right. */
  offset = 0;
  private curOffset = 0;
  /** Extra spin from swipes (radians/s, decays). */
  private spinV = 0;
  private yaw = 0;

  constructor() {
    this.scene.background = new THREE.Color(0x03050c);
    const hemi = new THREE.HemisphereLight(0x8aa8ff, 0x140c1c, 1.0);
    const key = new THREE.DirectionalLight(0xfff0e0, 2.4);
    key.position.set(6, 12, 8);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
    const rim = new THREE.DirectionalLight(0x55e6ff, 2.4);
    rim.position.set(-8, 6, -8);
    this.warm = new THREE.DirectionalLight(0xff9a40, 0);
    this.warm.position.set(-10, 6, 6);
    this.violet = new THREE.DirectionalLight(0xa040ff, 0);
    this.violet.position.set(12, 6, 4);
    this.scene.add(hemi, key, rim, this.warm, this.violet);

    // glowing hex platform
    const top = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.6, 0.5, 6), new THREE.MeshStandardMaterial({ color: 0x141c2c, metalness: 0.7, roughness: 0.35 }));
    top.position.y = -0.25;
    top.receiveShadow = true;
    const step = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.6, 0.4, 6), new THREE.MeshStandardMaterial({ color: 0x0c1220, metalness: 0.6, roughness: 0.5 }));
    step.position.y = -0.65;
    const gm = (c: number, k: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), toneMapped: false });
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(4.35, 0.07, 4, 6), gm(0x55e6ff, 2.2));
    this.ring.rotation.x = Math.PI / 2;
    this.ring.position.y = 0.02;
    this.ring2 = new THREE.Mesh(new THREE.RingGeometry(2.6, 2.7, 48), gm(0x55e6ff, 1.2));
    this.ring2.rotation.x = -Math.PI / 2;
    this.ring2.position.y = 0.01;
    const outer = new THREE.Mesh(new THREE.TorusGeometry(5.4, 0.05, 4, 6), gm(0xffc030, 1.4));
    outer.rotation.x = Math.PI / 2;
    outer.position.y = -0.44;
    this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 4.2, 10, 6, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x2a8cff, transparent: true, opacity: 0.06, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.beam.position.y = 5;
    this.plat.add(top, step, this.ring, this.ring2, outer, this.beam);
    this.scene.add(this.plat);

    // starfield + nebula dust
    const n = 1400;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(120 + Math.random() * 160);
      v.y = Math.abs(v.y) * 0.9 - 10;
      pos.set([v.x, v.y, v.z], i * 3);
      c.setHSL(Math.random() < 0.7 ? 0.58 : Math.random() < 0.5 ? 0.08 : 0.78, 0.6, 0.6 + Math.random() * 0.35);
      col.set([c.r, c.g, c.b], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.1, vertexColors: true, sizeAttenuation: true, transparent: true, opacity: 0.9, depthWrite: false }));
    this.scene.add(this.stars);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 48), new THREE.MeshStandardMaterial({ color: 0x05080f, roughness: 1 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.86;
    floor.receiveShadow = true;
    this.scene.add(floor);
  }

  setHero(id: string, skin = 0) {
    const key = id + ':' + skin;
    if (key === this.heroId) return;
    this.heroId = key;
    this.model?.dispose();
    const h = heroById(id);
    this.model = new RobotModel(h.model(h.skins[skin]?.pal ?? h.skins[0].pal), h.scale);
    this.model.morph = 0;
    this.target = 0;
    this.morphT = 0;
    this.t = 0;
    this.scene.add(this.model.root);
    (this.ring.material as THREE.MeshBasicMaterial).color.set(h.color).multiplyScalar(2.2);
    (this.ring2.material as THREE.MeshBasicMaterial).color.set(h.color).multiplyScalar(1.2);
  }

  setMode(m: ShowMode) {
    this.mode = m;
    if (m === 'title' && !this.foe) {
      this.foe = new RobotModel(vexorModel(), 1.05);
      this.foe.root.position.set(3.4, 0, -1.2);
      this.foe.root.rotation.y = -0.55;
      this.scene.add(this.foe.root);
    }
    if (this.foe) this.foe.root.visible = m === 'title';
    this.warm.intensity = m === 'title' ? 3.2 : 0;
    this.violet.intensity = m === 'title' ? 3.6 : 0;
    this.plat.visible = m === 'hangar';
    (this.scene.background as THREE.Color).setHex(m === 'title' ? 0x06040c : 0x03050c);
  }

  setLocked(locked: boolean) {
    if (!this.model) return;
    this.model.bodyMat.color.setScalar(locked ? 0.08 : 1);
    this.model.glowMat.color.setScalar(locked ? 0.15 : 1);
  }

  /** Swipe-to-spin. */
  spin(v: number) {
    this.spinV += v;
  }

  resize(w: number, h: number) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Dev: `?gallery=` lines models up for visual review. */
  gallery(defs: { def: ModelDef; scale: number }[]) {
    this.model?.dispose();
    this.model = null;
    this.plat.visible = false;
    const widths = defs.map((d) => d.def.height * d.scale * 0.75 + 1);
    const total = widths.reduce((a, b) => a + b, 0);
    let x = -total / 2;
    defs.forEach((d, i) => {
      const m = new RobotModel(d.def, d.scale);
      m.root.position.x = x + widths[i] / 2;
      m.root.rotation.y = 0.35;
      m.update(0);
      x += widths[i];
      this.scene.add(m.root);
    });
    this.galleryW = total;
  }
  galleryW = 0;

  update(dt: number) {
    this.t += dt;
    const m = this.model;
    const ph = performance.now() * 0.002;
    if (m) {
      if (this.mode === 'title') {
        m.root.position.set(-3.2, 0, 0);
        m.root.rotation.y = 0.6;
        m.morph = 0;
        m.bob = Math.sin(ph) * 0.03;
        m.ch.armL.set(-0.2 + Math.sin(ph) * 0.05, 0, 0.15);
        m.ch.armR.set(-0.5, 0, -0.1);
      } else {
        m.root.position.set(0, 0, 0);
        this.spinV *= Math.exp(-dt * 2.5);
        this.yaw += dt * (0.45 + this.spinV);
        m.root.rotation.y = this.yaw;
        if (this.t > 3.6) {
          this.t = 0;
          this.target = this.target ? 0 : 1;
          this.morphT = TRANSFORM_TIME;
        }
        if (this.morphT > 0) this.morphT = Math.max(0, this.morphT - dt);
        const k = 1 - this.morphT / TRANSFORM_TIME;
        m.morph = this.target ? k : 1 - k;
        if (m.morph > 0.5) m.wheelSpin += dt * 6;
        m.bob = Math.sin(ph) * 0.03;
        m.ch.armL.set(Math.sin(ph) * 0.05, 0, 0.1);
        m.ch.armR.set(-Math.sin(ph) * 0.05, 0, -0.1);
      }
      m.update(dt);
    }
    if (this.foe && this.mode === 'title') {
      this.foe.bob = Math.sin(ph * 0.8) * 0.04;
      this.foe.ch.armR.set(-0.3 + Math.sin(ph) * 0.05, 0, 0);
      this.foe.ch.head.set(0.1, Math.sin(ph * 0.5) * 0.1, 0);
      this.foe.update(dt);
    }
    this.ring2.rotation.z += dt * 0.4;
    (this.beam.material as THREE.MeshBasicMaterial).opacity = 0.05 + Math.sin(this.t * 2) * 0.02;
    this.stars.rotation.y += dt * 0.01;
    if (this.galleryW) {
      this.camera.position.set(0, this.galleryW * 0.18, this.galleryW * 0.62);
      this.camera.lookAt(0, this.galleryW * 0.06, 0);
      return;
    }
    this.curOffset += (this.offset - this.curOffset) * Math.min(1, dt * 4);
    const asp = this.camera.aspect;
    if (this.mode === 'title') {
      const z = asp < 1 ? 22 : 12.5;
      this.camera.position.set(0, 2.6, z);
      this.camera.lookAt(0, 2.2, 0);
      return;
    }
    // portrait: hero sits in the upper part above the stacked card; landscape: shifted by `offset`
    const portrait = asp < 1;
    const camX = portrait ? 0 : this.curOffset * -2.6;
    this.camera.position.set(camX, portrait ? 2.4 : 3.0, portrait ? 17 : 10.5);
    this.camera.lookAt(camX, portrait ? -1.2 : 1.7, 0);
  }
}
