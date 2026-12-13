import * as THREE from 'three';
import { clamp, damp, dampAngle } from '../core/math';
import type { World } from '../world/World';

/** Third-person orbit camera with collision, vehicle auto-follow and trauma screen shake. */
export class CameraRig {
  yaw = 0;
  pitch = 0.18;
  distance = 7;
  private curDist = 7;
  private target = new THREE.Vector3();
  private trauma = 0;
  private shakeT = 0;
  private idle = 0;
  private shoulder = 0;
  /** Cinematic override (boss intro / slow-mo kill). */
  cinematic: null | { pos: THREE.Vector3; look: THREE.Vector3 } = null;
  private _dir = new THREE.Vector3();
  private _pos = new THREE.Vector3();
  private _look = new THREE.Vector3();

  constructor(private cam: THREE.PerspectiveCamera) {}

  shakeScale = 1;
  addTrauma(t: number) {
    this.trauma = Math.min(1, this.trauma + t * this.shakeScale);
  }

  look(dx: number, dy: number) {
    this.yaw -= dx * 0.0032;
    this.pitch = clamp(this.pitch + dy * 0.0026, -0.35, 1.2);
    if (Math.abs(dx) + Math.abs(dy) > 0.5) this.idle = 0;
  }

  snap(x: number, y: number, z: number, yaw: number) {
    this.target.set(x, y, z);
    this.yaw = yaw + Math.PI;
    this.pitch = 0.18;
  }

  /** Forward direction on the ground plane (where the camera looks). */
  forward(out: THREE.Vector3) {
    return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }

  update(dt: number, realDt: number, focus: THREE.Vector3, opts: { vehicle: boolean; heading: number; speed: number; flying: boolean }, world?: World) {
    this.idle += realDt;
    const desired = opts.vehicle ? (opts.flying ? 12 : 9.5) : this.distance;
    if (opts.vehicle && this.idle > 0.9 && opts.speed > 3) this.yaw = dampAngle(this.yaw, opts.heading + Math.PI, 2.5, realDt);
    this.target.x = damp(this.target.x, focus.x, 14, realDt);
    this.target.y = damp(this.target.y, focus.y + (opts.vehicle ? 1.6 : 2.3), 10, realDt);
    this.target.z = damp(this.target.z, focus.z, 14, realDt);

    const cp = Math.cos(this.pitch);
    this._dir.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    let dist = desired;
    if (world) {
      const hit = world.raycast(this.target, this._dir, desired + 0.5);
      dist = Math.min(desired, Math.max(1.5, hit - 0.6));
    }
    this.curDist = dist < this.curDist ? dist : damp(this.curDist, dist, 4, realDt);
    this._pos.copy(this.target).addScaledVector(this._dir, this.curDist);
    if (this._pos.y < 0.4) this._pos.y = 0.4;
    this._look.copy(this.target);
    // over-the-shoulder offset in robot mode so the crosshair is not hidden by the hero
    this.shoulder = damp(this.shoulder, opts.vehicle ? 0 : 1.15, 5, realDt);
    const rx = Math.cos(this.yaw) * this.shoulder, rz = -Math.sin(this.yaw) * this.shoulder;
    this._pos.x += rx;
    this._pos.z += rz;
    this._look.x += rx;
    this._look.z += rz;
    this._look.y += opts.vehicle ? 0 : 0.5;

    if (this.cinematic) {
      this._pos.copy(this.cinematic.pos);
      this._look.copy(this.cinematic.look);
    }

    // trauma shake (squared falloff, noise-ish sines)
    this.trauma = Math.max(0, this.trauma - realDt * 1.6);
    const s = this.trauma * this.trauma;
    if (s > 0) {
      this.shakeT += realDt * 40;
      const t = this.shakeT;
      this._pos.x += (Math.sin(t * 1.1) + Math.sin(t * 2.3) * 0.5) * s * 0.5;
      this._pos.y += (Math.sin(t * 1.7) + Math.sin(t * 3.1) * 0.5) * s * 0.4;
      this._pos.z += (Math.sin(t * 1.3 + 2) + Math.sin(t * 2.9) * 0.5) * s * 0.5;
    }
    this.cam.position.copy(this._pos);
    this.cam.lookAt(this._look);
    void dt;
  }
}
