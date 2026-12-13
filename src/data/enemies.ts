import type { ModelDef } from '../render/ModelKit';
import {
  bomberModel,
  bruteModel,
  gruntModel,
  juggernautModel,
  raiderModel,
  sniperModel,
  stalkerModel,
  swarmModel,
  wardenModel,
} from '../render/enemyModels';

export type EnemyType = 'grunt' | 'sniper' | 'swarm' | 'brute' | 'bomber' | 'stalker' | 'warden' | 'juggernaut' | 'raider';
export type AttackKind = 'melee' | 'snipe' | 'bolts' | 'slam' | 'mortar' | 'slash' | 'support' | 'beam';

export interface EnemyDef {
  type: EnemyType;
  name: string;
  model: () => ModelDef;
  scale: number;
  hp: number;
  dmg: number;
  speed: number;
  radius: number;
  height: number;
  /** Distance at which it starts attacking. */
  attackRange: number;
  /** Distance it tries to keep from the target. */
  preferRange: number;
  aggroRange: number;
  attackCd: number;
  attack: AttackKind;
  flying: number;
  /** Damage reduction for hits from the front (0..1). */
  frontShield: number;
  /** Spawns in groups of this size. */
  group: number;
  xp: number;
  /** Mini-boss display name (levels 5, 15, …). */
  miniName: string;
}

export const ENEMIES: Record<EnemyType, EnemyDef> = {
  grunt: {
    type: 'grunt', name: 'Grunt', model: gruntModel, scale: 1, hp: 40, dmg: 9, speed: 6.5, radius: 0.9, height: 2.4,
    attackRange: 2.8, preferRange: 2, aggroRange: 30, attackCd: 1.4, attack: 'melee', flying: 0, frontShield: 0, group: 3, xp: 10,
    miniName: 'Gutripper, Grunt Overlord',
  },
  sniper: {
    type: 'sniper', name: 'Sniper', model: sniperModel, scale: 1, hp: 32, dmg: 16, speed: 5, radius: 0.8, height: 3.2,
    attackRange: 45, preferRange: 26, aggroRange: 48, attackCd: 3.2, attack: 'snipe', flying: 0, frontShield: 0, group: 1, xp: 14,
    miniName: 'Longshot Prime',
  },
  swarm: {
    type: 'swarm', name: 'Drone Swarm', model: swarmModel, scale: 1, hp: 14, dmg: 4, speed: 10, radius: 0.6, height: 1,
    attackRange: 16, preferRange: 9, aggroRange: 40, attackCd: 1.6, attack: 'bolts', flying: 4, frontShield: 0, group: 5, xp: 5,
    miniName: 'Hive Queen',
  },
  brute: {
    type: 'brute', name: 'Brute', model: bruteModel, scale: 1, hp: 140, dmg: 22, speed: 4.2, radius: 1.5, height: 3.8,
    attackRange: 4.2, preferRange: 3, aggroRange: 30, attackCd: 2.4, attack: 'slam', flying: 0, frontShield: 0.8, group: 1, xp: 30,
    miniName: 'Bulwark the Unbroken',
  },
  bomber: {
    type: 'bomber', name: 'Siege Walker', model: bomberModel, scale: 1, hp: 70, dmg: 18, speed: 4.5, radius: 1.2, height: 2.8,
    attackRange: 34, preferRange: 22, aggroRange: 40, attackCd: 3, attack: 'mortar', flying: 0, frontShield: 0, group: 1, xp: 20,
    miniName: 'Groundbreaker Mk-III',
  },
  stalker: {
    type: 'stalker', name: 'Shadow Stalker', model: stalkerModel, scale: 1, hp: 55, dmg: 16, speed: 11, radius: 0.85, height: 3,
    attackRange: 3, preferRange: 2, aggroRange: 36, attackCd: 1.6, attack: 'slash', flying: 0, frontShield: 0, group: 2, xp: 20,
    miniName: 'Nightfang',
  },
  warden: {
    type: 'warden', name: 'Cryo Warden', model: wardenModel, scale: 1, hp: 80, dmg: 10, speed: 4.5, radius: 1.1, height: 3.4,
    attackRange: 24, preferRange: 16, aggroRange: 36, attackCd: 5, attack: 'support', flying: 1.2, frontShield: 0, group: 1, xp: 25,
    miniName: 'Rimefrost Overseer',
  },
  juggernaut: {
    type: 'juggernaut', name: 'Magma Titan', model: juggernautModel, scale: 1, hp: 260, dmg: 7, speed: 3.2, radius: 2, height: 4.5,
    attackRange: 20, preferRange: 12, aggroRange: 36, attackCd: 4.5, attack: 'beam', flying: 0, frontShield: 0, group: 1, xp: 45,
    miniName: 'Cinderheart, the Living Furnace',
  },
  raider: {
    type: 'raider', name: 'Jet Raider', model: raiderModel, scale: 1, hp: 45, dmg: 7, speed: 13, radius: 1.1, height: 1.4,
    attackRange: 26, preferRange: 13, aggroRange: 46, attackCd: 1.9, attack: 'bolts', flying: 7, frontShield: 0, group: 2, xp: 18,
    miniName: 'Skyreaver Ace',
  },
};
