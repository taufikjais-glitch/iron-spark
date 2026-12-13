import * as THREE from 'three';
import { BUILDINGS, type BuildingId } from '../data/base';

/**
 * The Forge Base hub: a top-down isometric 3D diorama of the player's buildings.
 * Building size and detail grow with level; upgrading buildings show scaffolding and a spinning ring.
 * Tap a building to select it (see pick()).
 */
const TILE = 5;
const glowMat = (c: number, k = 1.6) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), toneMapped: false });

interface BNode {
  id: BuildingId;
  group: THREE.Group;
  spin: THREE.Object3D[];
  pulse: THREE.MeshBasicMaterial[];
  ring: THREE.Mesh;
  scaffold: THREE.Group;
  lvl: number;
  busy: boolean;
}

export class BaseScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 1, 400);
  private nodes = new Map<BuildingId, BNode>();
  private hit: THREE.Object3D[] = [];
  private ray = new THREE.Raycaster();
  private selRing: THREE.Mesh;
  private wallGroup = new THREE.Group();
  private drones: THREE.Object3D[] = [];
  private t = 0;
  private body = new THREE.MeshStandardMaterial({ color: 0x6a7488, metalness: 0.45, roughness: 0.55 });
  private dark = new THREE.MeshStandardMaterial({ color: 0x343c4c, metalness: 0.4, roughness: 0.7 });
  private plate = new THREE.MeshStandardMaterial({ color: 0x9aa4b4, metalness: 0.5, roughness: 0.45 });
  /** Pan offset in world units (drag to look around). */
  pan = new THREE.Vector2();
  /** Hologram blueprint for buildings that are not built yet. */
  static ghost = new THREE.MeshStandardMaterial({ color: 0x2a6a9a, emissive: 0x2a8aff, emissiveIntensity: 0.55, transparent: true, opacity: 0.4, roughness: 1, depthWrite: false });
  selected: BuildingId | null = null;

  constructor() {
    this.scene.background = new THREE.Color(0x101a2e);
    this.scene.fog = new THREE.Fog(0x101a2e, 80, 180);
    const hemi = new THREE.HemisphereLight(0xb0c8ff, 0x3a3048, 2.2);
    const key = new THREE.DirectionalLight(0xffe8d0, 3.2);
    key.position.set(20, 40, 10);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40 });
    this.scene.add(hemi, key);
    // ground: plaza with hex grid lines
    const ground = new THREE.Mesh(new THREE.CircleGeometry(48, 6), new THREE.MeshStandardMaterial({ color: 0x3a4a3a, roughness: 0.9, metalness: 0.2 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0x2a2620, roughness: 1 }));
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = -0.05;
    const grid = new THREE.GridHelper(90, 18, 0x2a6a8a, 0x1a3448);
    grid.position.y = 0.02;
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.35;
    const edge = new THREE.Mesh(new THREE.TorusGeometry(48, 0.25, 4, 6), glowMat(0x55e6ff, 1.2));
    edge.rotation.x = Math.PI / 2;
    this.scene.add(outer, ground, grid, edge, this.wallGroup);
    // roads between buildings
    const road = new THREE.MeshStandardMaterial({ color: 0x4a4e58, roughness: 0.8 });
    for (const [w, d] of [[64, 4], [4, 64]]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), road);
      r.position.y = 0.03;
      r.receiveShadow = true;
      this.scene.add(r);
    }
    for (const b of BUILDINGS) {
      const g = new THREE.Group();
      g.position.set(b.at[0] * TILE * 1.6, 0, b.at[1] * TILE * 1.6);
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.6, 0.4, 6), this.dark);
      pad.position.y = 0.2;
      pad.receiveShadow = true;
      const padGlow = new THREE.Mesh(new THREE.TorusGeometry(5.3, 0.08, 4, 6), glowMat(b.color, 1.3));
      padGlow.rotation.x = Math.PI / 2;
      padGlow.position.y = 0.42;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.12, 6, 32), glowMat(0xffc030, 2));
      ring.rotation.x = Math.PI / 2;
      ring.visible = false;
      const scaffold = new THREE.Group();
      const sm = new THREE.MeshStandardMaterial({ color: 0xffb020, metalness: 0.3, roughness: 0.6 });
      for (const [x, z] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.2, 7, 0.2), sm);
        p.position.set(x, 3.5, z);
        scaffold.add(p);
      }
      for (const y of [2.5, 5]) for (const [w, d, x, z] of [[6, 0.15, 0, -3], [6, 0.15, 0, 3], [0.15, 6, -3, 0], [0.15, 6, 3, 0]]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(w || 0.15, 0.15, d || 0.15), sm);
        bar.position.set(x, y, z);
        scaffold.add(bar);
      }
      scaffold.visible = false;
      g.add(pad, padGlow, ring, scaffold);
      const hitBox = new THREE.Mesh(new THREE.CylinderGeometry(5.4, 5.4, 9, 6), new THREE.MeshBasicMaterial({ visible: false }));
      hitBox.position.y = 4.5;
      hitBox.userData.id = b.id;
      g.add(hitBox);
      this.hit.push(hitBox);
      this.scene.add(g);
      this.nodes.set(b.id, { id: b.id, group: g, spin: [], pulse: [], ring, scaffold, lvl: -1, busy: false });
    }
    this.selRing = new THREE.Mesh(new THREE.RingGeometry(5.6, 6.2, 6), glowMat(0xffffff, 1.4));
    this.selRing.rotation.x = -Math.PI / 2;
    this.selRing.position.y = 0.5;
    this.selRing.visible = false;
    this.scene.add(this.selRing);
    // patrol drones
    for (let i = 0; i < 3; i++) {
      const d = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.OctahedronGeometry(0.6), this.plate);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), glowMat(0x55e6ff, 2));
      eye.position.z = 0.45;
      d.add(hull, eye);
      this.drones.push(d);
      this.scene.add(d);
    }
  }

  /** Rebuild building models whose level or upgrade state changed. */
  sync(levels: Record<BuildingId, { lvl: number; until: number }>, now = Date.now()) {
    for (const b of BUILDINGS) {
      const n = this.nodes.get(b.id)!;
      const st = levels[b.id];
      const busy = st.until > now;
      n.ring.visible = n.scaffold.visible = busy;
      n.busy = busy;
      if (n.lvl === st.lvl) continue;
      n.lvl = st.lvl;
      const old = n.group.getObjectByName('bld');
      if (old) {
        n.group.remove(old);
        old.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      }
      n.spin = [];
      n.pulse = [];
      const bld = this.building(b.id, st.lvl, b.color, n);
      bld.name = 'bld';
      n.group.add(bld);
    }
    this.walls(levels.turrets.lvl);
  }

  private mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  private building(id: BuildingId, lvl: number, color: number, n: BNode): THREE.Group {
    const g = new THREE.Group();
    const L = Math.max(1, lvl);
    const k = 0.75 + Math.min(lvl, 10) * 0.05;
    g.scale.setScalar(k);
    const gm = glowMat(color, lvl ? 1.8 : 0.5);
    n.pulse.push(gm);
    const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
    switch (id) {
      case 'workshop': {
        this.mesh(box(7, 3.4, 5), this.body, 0, 2.1, 0, g);
        this.mesh(box(7.4, 0.4, 5.4), this.plate, 0, 4, 0, g);
        this.mesh(box(4, 2.4, 0.2), this.dark, 0, 1.6, 2.55, g);
        this.mesh(box(4.2, 0.15, 0.1), gm, 0, 2.9, 2.62, g);
        const crane = new THREE.Group();
        crane.position.set(2.5, 4.2, -1);
        this.mesh(box(0.4, 3 + L * 0.2, 0.4), this.plate, 0, 1.5, 0, crane);
        this.mesh(box(5, 0.3, 0.3), this.plate, -1.5, 3 + L * 0.2, 0, crane);
        g.add(crane);
        n.spin.push(crane);
        break;
      }
      case 'armory': {
        this.mesh(new THREE.CylinderGeometry(3.2, 3.6, 3, 6), this.body, 0, 1.9, 0, g);
        this.mesh(new THREE.CylinderGeometry(2.4, 3.2, 1.2, 6), this.plate, 0, 4, 0, g);
        for (let i = 0; i < Math.min(6, 2 + Math.floor(L / 2)); i++) {
          const a = (i / 6) * Math.PI * 2;
          const r = this.mesh(box(0.3, 2.4, 0.3), this.dark, Math.cos(a) * 3.4, 2, Math.sin(a) * 3.4, g);
          r.rotation.z = 0.15;
        }
        this.mesh(box(6.6, 0.15, 0.15), gm, 0, 3.2, 0, g).rotation.y = 0.5;
        break;
      }
      case 'power': {
        this.mesh(new THREE.CylinderGeometry(2.6, 3.4, 2, 8), this.dark, 0, 1.4, 0, g);
        const core = this.mesh(new THREE.IcosahedronGeometry(1.4 + L * 0.06, 0), gm, 0, 4, 0, g);
        n.spin.push(core);
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
          this.mesh(box(0.5, 4.5, 0.5), this.plate, Math.cos(a) * 2.6, 3.2, Math.sin(a) * 2.6, g);
        }
        const ring = this.mesh(new THREE.TorusGeometry(2.4, 0.12, 6, 24), gm, 0, 4, 0, g);
        ring.rotation.x = Math.PI / 2;
        n.spin.push(ring);
        break;
      }
      case 'medbay': {
        this.mesh(box(6, 2.6, 4.4), this.body, 0, 1.7, 0, g);
        this.mesh(new THREE.CylinderGeometry(2, 2, 0.5, 6), this.plate, 0, 3.25, 0, g);
        this.mesh(box(2.6, 0.3, 0.7), gm, 0, 3.6, 0, g);
        this.mesh(box(0.7, 0.3, 2.6), gm, 0, 3.6, 0, g);
        this.mesh(box(5, 1.2, 0.1), glowMat(0x9affc0, 1.2), 0, 1.8, 2.22, g);
        break;
      }
      case 'radar': {
        this.mesh(new THREE.CylinderGeometry(1.4, 2.2, 3, 6), this.body, 0, 1.9, 0, g);
        const dish = new THREE.Group();
        dish.position.y = 3.6;
        const d = this.mesh(new THREE.CylinderGeometry(2.6, 0.6, 0.8, 12, 1, true), this.plate, 0, 0.8, 0.4, dish);
        d.rotation.x = -0.9;
        (d.material as THREE.Material).side = THREE.DoubleSide;
        this.mesh(new THREE.SphereGeometry(0.3, 8, 6), gm, 0, 1.4, 1.4, dish);
        g.add(dish);
        n.spin.push(dish);
        break;
      }
      case 'training': {
        this.mesh(new THREE.CylinderGeometry(3.6, 3.8, 0.8, 8), this.body, 0, 0.8, 0, g);
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2;
          const t = this.mesh(new THREE.CylinderGeometry(0.5, 0.6, 1.8, 6), this.dark, Math.cos(a) * 2.2, 2, Math.sin(a) * 2.2, g);
          this.mesh(new THREE.TorusGeometry(0.45, 0.08, 4, 12), gm, 0, 1, 0, t);
        }
        const holo = this.mesh(new THREE.OctahedronGeometry(1 + L * 0.05), gm, 0, 3.2, 0, g);
        n.spin.push(holo);
        break;
      }
      case 'turrets': {
        // command bunker in the middle of the base
        this.mesh(new THREE.CylinderGeometry(3, 3.6, 2.2, 6), this.body, 0, 1.5, 0, g);
        const head = new THREE.Group();
        head.position.y = 3;
        this.mesh(box(2.4, 1.1, 2.4), this.plate, 0, 0, 0, head);
        this.mesh(new THREE.CylinderGeometry(0.2, 0.2, 2.6, 6), this.dark, 0.5, 0, 1.6, head).rotation.x = Math.PI / 2;
        this.mesh(new THREE.CylinderGeometry(0.2, 0.2, 2.6, 6), this.dark, -0.5, 0, 1.6, head).rotation.x = Math.PI / 2;
        this.mesh(box(1.6, 0.2, 0.1), gm, 0, 0.2, 1.22, head);
        g.add(head);
        n.spin.push(head);
        break;
      }
    }
    if (lvl === 0) {
      // not built yet: ghosted foundations
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.material !== gm) m.material = BaseScene.ghost;
      });
    }
    // level pips around the pad
    for (let i = 0; i < lvl; i++) {
      const a = (i / 10) * Math.PI * 2;
      this.mesh(box(0.4, 0.2, 0.4), gm, Math.cos(a) * 4.6 / k, 0.55 / k, Math.sin(a) * 4.6 / k, g);
    }
    return g;
  }

  private wallLvl = -1;
  private walls(lvl: number) {
    if (lvl === this.wallLvl) return;
    this.wallLvl = lvl;
    this.wallGroup.clear();
    const R = 44;
    const seg = new THREE.BoxGeometry(14, 2.6 + lvl * 0.2, 1.6);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const w = new THREE.Mesh(seg, this.body);
      w.position.set(Math.cos(a + Math.PI / 6) * R * 0.92, 1.3, Math.sin(a + Math.PI / 6) * R * 0.92);
      w.rotation.y = -(a + Math.PI / 6) + Math.PI / 2;
      w.castShadow = true;
      this.wallGroup.add(w);
    }
    for (let i = 0; i < 2 + lvl; i++) {
      const a = (i / (2 + lvl)) * Math.PI * 2;
      const t = new THREE.Group();
      t.position.set(Math.cos(a) * R * 0.92, 0, Math.sin(a) * R * 0.92);
      const b = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.5, 3.2, 6), this.dark);
      b.position.y = 1.6;
      const h = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.9, 1.6), this.plate);
      h.position.y = 3.6;
      const e = new THREE.Mesh(new THREE.BoxGeometry(1, 0.15, 0.1), glowMat(0xff9a30, 2));
      e.position.set(0, 3.7, 0.82);
      t.add(b, h, e);
      t.rotation.y = -a + Math.PI / 2 + Math.PI;
      this.wallGroup.add(t);
    }
  }

  resize(w: number, h: number) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Normalised device coords → building id (or null). */
  pick(nx: number, ny: number): BuildingId | null {
    this.ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const h = this.ray.intersectObjects(this.hit, false)[0];
    return h ? (h.object.userData.id as BuildingId) : null;
  }

  select(id: BuildingId | null) {
    this.selected = id;
    this.selRing.visible = !!id;
    if (id) this.selRing.position.copy(this.nodes.get(id)!.group.position).setY(0.5);
  }

  update(dt: number) {
    this.t += dt;
    for (const n of this.nodes.values()) {
      for (const s of n.spin) s.rotation.y += dt * (n.busy ? 2.5 : 0.6);
      n.ring.rotation.z += dt * 3;
      n.ring.position.y = 1 + (Math.sin(this.t * 2) * 0.5 + 0.5) * 6;
      const k = 1.3 + Math.sin(this.t * 2.4 + n.group.position.x) * 0.35;
      for (const m of n.pulse) m.color.setHex(BUILDINGS.find((b) => b.id === n.id)!.color).multiplyScalar(n.lvl ? k : 0.4);
    }
    this.selRing.rotation.z += dt * 0.8;
    this.drones.forEach((d, i) => {
      const a = this.t * (0.25 + i * 0.07) + i * 2.1;
      const r = 18 + i * 8;
      d.position.set(Math.cos(a) * r, 9 + i * 2 + Math.sin(this.t * 2 + i) * 0.5, Math.sin(a) * r);
      d.rotation.y = -a;
    });
    // camera: isometric 3/4 view; zoom to fit narrow screens
    const asp = this.camera.aspect;
    const dist = asp < 1 ? Math.min(200, 78 / asp) : asp < 1.6 ? 110 : 95;
    const fog = this.scene.fog as THREE.Fog;
    fog.near = dist * 0.8; fog.far = dist * 2;
    const cx = this.pan.x, cz = this.pan.y;
    this.camera.position.set(cx + dist * 0.55, dist * 0.72, cz + dist * 0.55);
    this.camera.lookAt(cx, 0, cz + (asp > 1.6 ? 4 : 0));
  }
}
