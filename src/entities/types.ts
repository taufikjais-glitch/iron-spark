import type * as THREE from 'three';

export type Team = 'player' | 'enemy';
export type HitKind = 'melee' | 'ranged' | 'ram' | 'special' | 'explosion' | 'hazard';

export interface HitInfo {
  dmg: number;
  from: THREE.Vector3;
  kind: HitKind;
  knock?: number;
  /** Upward launch velocity. */
  launch?: number;
  stun?: number;
  crit?: boolean;
  /** Hit-stop seconds on a successful hit. */
  stop?: number;
}

/** Anything that can be damaged: enemies, bosses, generators, the beacon, the convoy, the player. */
export interface Hittable {
  pos: THREE.Vector3;
  radius: number;
  height: number;
  alive: boolean;
  /** Apply a hit; return the damage actually dealt (0 = blocked / immune). */
  takeHit(h: HitInfo): number;
  /** Optional world-space weak points (×2.5 damage). */
  weakPoints?(): THREE.Vector3[];
  /** Distance from a weak point that still counts as a weak-point hit (default 2.8). */
  weakRadius?: number;
  /** Ignore for auto-aim (e.g. hidden). */
  untargetable?: boolean;
  /** Sparks colour when hit. */
  hitColor?: number;
}
