import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { BiomeDef } from '../data/biomes';

export type Quality = 'low' | 'medium' | 'high';

/** WebGL renderer, scene, lights, shadows and bloom post-processing. */
export class Renderer {
  readonly gl: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(62, 1, 0.1, 600);
  readonly sun = new THREE.DirectionalLight(0xffffff, 2.5);
  readonly hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1.1);
  private composer: EffectComposer;
  private renderPass: RenderPass;
  private active: { scene: THREE.Scene; camera: THREE.PerspectiveCamera };
  onResize?: (w: number, h: number) => void;
  private bloom: UnrealBloomPass;
  private quality: Quality = 'high';
  private pixelRatio = 1;
  /** Adaptive quality bookkeeping. */
  private slowFrames = 0;
  private fastFrames = 0;
  private adaptiveScale = 1;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFSoftShadowMap;
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.05;
    this.gl.outputColorSpace = THREE.SRGBColorSpace;

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -45;
    sc.right = 45;
    sc.top = 45;
    sc.bottom = -45;
    sc.near = 1;
    sc.far = 160;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target, this.hemi);

    this.composer = new EffectComposer(this.gl);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.active = { scene: this.scene, camera: this.camera };
    this.composer.addPass(this.renderPass);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.38, 0.9);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  setQuality(q: Quality) {
    this.quality = q;
    this.adaptiveScale = 1;
    this.gl.shadowMap.enabled = q !== 'low';
    this.sun.shadow.mapSize.set(q === 'high' ? 2048 : 1024, q === 'high' ? 2048 : 1024);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.bloom.enabled = q !== 'low';
    this.resize();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const maxPr = this.quality === 'high' ? 2 : this.quality === 'medium' ? 1.5 : 1;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, maxPr) * this.adaptiveScale;
    this.gl.setPixelRatio(this.pixelRatio);
    this.gl.setSize(w, h, false);
    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(Math.floor(w / 2), Math.floor(h / 2));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.onResize?.(w, h);
  }

  /** Choose which scene/camera is drawn (game level or menu showroom). */
  use(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.active = { scene, camera };
    this.renderPass.scene = scene;
    this.renderPass.camera = camera;
  }

  applyBiome(b: BiomeDef) {
    this.scene.background = new THREE.Color(b.sky);
    this.scene.fog = new THREE.Fog(b.fog, b.fogNear, b.fogFar);
    this.sun.color.setHex(b.sun);
    this.sun.intensity = b.sunIntensity;
    this.hemi.color.setHex(b.hemiSky);
    this.hemi.groundColor.setHex(b.hemiGround);
    this.hemi.intensity = b.id === 'space' ? 1.1 : b.id === 'volcanic' ? 1.5 : 1.25;
  }

  /** Keep the shadow frustum centred on the action. */
  followSun(x: number, z: number) {
    this.sun.position.set(x - 28, 58, z - 38);
    this.sun.target.position.set(x, 0, z);
  }

  /** Adaptive resolution: drop pixel ratio when frames are consistently slow. */
  trackFrame(dt: number) {
    if (dt > 1 / 45) {
      this.slowFrames++;
      this.fastFrames = 0;
    } else if (dt < 1 / 58) {
      this.fastFrames++;
      this.slowFrames = Math.max(0, this.slowFrames - 1);
    }
    if (this.slowFrames > 90 && this.adaptiveScale > 0.6) {
      this.adaptiveScale -= 0.1;
      this.slowFrames = 0;
      this.resize();
    } else if (this.fastFrames > 600 && this.adaptiveScale < 1) {
      this.adaptiveScale = Math.min(1, this.adaptiveScale + 0.1);
      this.fastFrames = 0;
      this.resize();
    }
  }

  render() {
    if (this.quality === 'low') this.gl.render(this.active.scene, this.active.camera);
    else this.composer.render();
  }
}
