import * as THREE from 'three';
import { heroById } from '../data/heroes';
import { RobotModel } from './ModelKit';
import { TRANSFORM_TIME } from '../entities/Player';

/** Menu backdrop: a hangar platform with the selected hero rotating and transforming. */
export class Showroom {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 1, 0.1, 300);
  private model: RobotModel | null = null;
  private heroId = '';
  private t = 0;
  private morphT = 0;
  private target = 0;
  private ring: THREE.Mesh;
  private sparks: THREE.Points;
  /** Horizontal framing: -1 = hero on the left, 0 = centred. */
  offset = 0;
  private curOffset = 0;

  constructor() {
    this.scene.background = new THREE.Color(0x070b16);
    this.scene.fog = new THREE.Fog(0x070b16, 18, 60);
    const hemi = new THREE.HemisphereLight(0x8aa8ff, 0x1a1020, 1.2);
    const key = new THREE.DirectionalLight(0xfff0e0, 2.6);
    key.position.set(6, 12, 8);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    const sc = key.shadow.camera;
    sc.left = sc.bottom = -8;
    sc.right = sc.top = 8;
    const rim = new THREE.DirectionalLight(0x55e6ff, 2.2);
    rim.position.set(-8, 6, -8);
    this.scene.add(hemi, key, rim);
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(6, 6.4, 0.5, 48), new THREE.MeshStandardMaterial({ color: 0x1a2030, metalness: 0.6, roughness: 0.4 }));
    floor.position.y = -0.25;
    floor.receiveShadow = true;
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(5.6, 0.06, 6, 64), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x55e6ff).multiplyScalar(2), toneMapped: false }));
    this.ring.rotation.x = Math.PI / 2;
    this.ring.position.y = 0.02;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0x0a0e18, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.5;
    ground.receiveShadow = true;
    // hangar pillars
    const pg = new THREE.BoxGeometry(1.2, 14, 1.2);
    const pm = new THREE.MeshStandardMaterial({ color: 0x1c2232, metalness: 0.5, roughness: 0.6 });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const p = new THREE.Mesh(pg, pm);
      p.position.set(Math.cos(a) * 18, 6.5, Math.sin(a) * 18);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.15, 12, 0.15), new THREE.MeshBasicMaterial({ color: new THREE.Color(i % 2 ? 0xff3a4c : 0x55e6ff).multiplyScalar(1.5), toneMapped: false }));
      strip.position.set(Math.cos(a) * 17.3, 6.5, Math.sin(a) * 17.3);
      this.scene.add(p, strip);
    }
    const n = 300;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 30;
      pos[i * 3 + 1] = Math.random() * 12;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 30;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.sparks = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x88ccff, size: 0.06, transparent: true, opacity: 0.7 }));
    this.scene.add(floor, this.ring, ground, this.sparks);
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
  }

  /** Dev: `?gallery=enemies|bosses` lines models up on the platform for visual review. */
  gallery(defs: { def: import('./ModelKit').ModelDef; scale: number }[]) {
    this.model?.dispose();
    this.model = null;
    let x = 0;
    const widths = defs.map((d) => d.def.height * d.scale * 0.75 + 1);
    const total = widths.reduce((a, b) => a + b, 0);
    x = -total / 2;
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

  setLocked(locked: boolean) {
    if (!this.model) return;
    this.model.bodyMat.color.setScalar(locked ? 0.12 : 1);
    this.model.glowMat.color.setScalar(locked ? 0.2 : 1);
  }

  resize(w: number, h: number) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number) {
    this.t += dt;
    const m = this.model;
    if (m) {
      m.root.rotation.y += dt * 0.5;
      // transform back and forth every few seconds
      if (this.t > 3.2) {
        this.t = 0;
        this.target = this.target ? 0 : 1;
        this.morphT = TRANSFORM_TIME;
      }
      if (this.morphT > 0) this.morphT = Math.max(0, this.morphT - dt);
      const k = 1 - this.morphT / TRANSFORM_TIME;
      m.morph = this.target ? k : 1 - k;
      if (m.morph > 0.5) m.wheelSpin += dt * 6;
      const ph = performance.now() * 0.002;
      m.bob = Math.sin(ph) * 0.03;
      m.ch.armL.set(Math.sin(ph) * 0.05, 0, 0.1);
      m.ch.armR.set(-Math.sin(ph) * 0.05, 0, -0.1);
      m.update(dt);
    }
    this.ring.rotation.z += dt * 0.3;
    this.sparks.rotation.y += dt * 0.02;
    if (this.galleryW) {
      this.camera.position.set(0, this.galleryW * 0.18, this.galleryW * 0.62);
      this.camera.lookAt(0, this.galleryW * 0.06, 0);
      return;
    }
    this.curOffset += (this.offset - this.curOffset) * Math.min(1, dt * 4);
    const w = window.innerWidth;
    const narrow = w < 760;
    const camX = narrow ? 0 : this.curOffset * -3.2;
    this.camera.position.set(camX + 0, narrow ? 4.6 : 3.4, narrow ? 15 : 11.5);
    this.camera.lookAt(camX, 1.6, 0);
  }
}
