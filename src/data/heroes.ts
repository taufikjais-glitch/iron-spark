import type { ModelDef } from '../render/ModelKit';
import { graniteModel, skyhawkModel, titanModel, voltModel } from '../render/heroModels';

export type HeroId = 'titan' | 'volt' | 'skyhawk' | 'granite';
export type RangedKind = 'cannon' | 'twin' | 'missile' | 'heavy';
export type SpecialKind = 'shieldBash' | 'dash' | 'barrage' | 'slam';

export interface HeroDef {
  id: HeroId;
  name: string;
  title: string;
  vehicleName: string;
  blurb: string;
  model: () => ModelDef;
  /** Robot scale. */
  scale: number;
  color: string;
  /** 0..1 values for the select-screen stat bars. */
  bars: { hp: number; speed: number; power: number; range: number };
  hp: number;
  walk: number;
  run: number;
  vehicleSpeed: number;
  jump: number;
  flies: boolean;
  armor: number;
  melee: { name: string; dmg: number; range: number; arc: number; speed: number };
  ranged: { name: string; kind: RangedKind; dmg: number; rate: number; speed: number; splash: number; vehicle: boolean };
  special: { name: string; kind: SpecialKind; cost: number; desc: string };
  /** Level that must be completed to unlock (0 = available). */
  unlockAfter: number;
}

export const HEROES: HeroDef[] = [
  {
    id: 'titan',
    name: 'Titan Prime',
    title: 'Vanguard Leader',
    vehicleName: 'Heavy hauler truck',
    blurb: 'Steadfast commander. Cleaves with an energy axe and shatters lines with a shield bash.',
    model: titanModel,
    scale: 1,
    color: '#e0353f',
    bars: { hp: 0.85, speed: 0.55, power: 0.8, range: 0.5 },
    hp: 170,
    walk: 7,
    run: 12,
    vehicleSpeed: 34,
    jump: 11,
    flies: false,
    armor: 0.15,
    melee: { name: 'Energy Axe', dmg: 24, range: 3.4, arc: 2.2, speed: 1 },
    ranged: { name: 'Arm Cannon', kind: 'cannon', dmg: 14, rate: 3.2, speed: 55, splash: 0, vehicle: false },
    special: { name: 'Shield Bash', kind: 'shieldBash', cost: 40, desc: 'Charge forward behind an energy shield, smashing and stunning everything in the way.' },
    unlockAfter: 0,
  },
  {
    id: 'volt',
    name: 'Volt Runner',
    title: 'Scout',
    vehicleName: 'Sports car',
    blurb: 'The fastest bot in the Vanguard. Twin blasters and a lightning dash through enemy lines.',
    model: voltModel,
    scale: 0.95,
    color: '#f2c014',
    bars: { hp: 0.45, speed: 1, power: 0.55, range: 0.7 },
    hp: 110,
    walk: 8.5,
    run: 15,
    vehicleSpeed: 46,
    jump: 12,
    flies: false,
    armor: 0,
    melee: { name: 'Shock Knuckles', dmg: 15, range: 2.8, arc: 1.8, speed: 1.35 },
    ranged: { name: 'Twin Blasters', kind: 'twin', dmg: 7, rate: 9, speed: 70, splash: 0, vehicle: false },
    special: { name: 'Volt Dash', kind: 'dash', cost: 30, desc: 'Blink forward in a streak of lightning, invulnerable, shocking everything you pass.' },
    unlockAfter: 0,
  },
  {
    id: 'skyhawk',
    name: 'Skyhawk',
    title: 'Aerial Striker',
    vehicleName: 'Jet (flies)',
    blurb: 'Rules the sky. Homing missiles in both modes and a devastating missile barrage.',
    model: skyhawkModel,
    scale: 0.95,
    color: '#cfd6df',
    bars: { hp: 0.4, speed: 0.8, power: 0.65, range: 1 },
    hp: 100,
    walk: 7.5,
    run: 13,
    vehicleSpeed: 40,
    jump: 13,
    flies: true,
    armor: 0,
    melee: { name: 'Wing Blades', dmg: 16, range: 3, arc: 2.4, speed: 1.15 },
    ranged: { name: 'Homing Missiles', kind: 'missile', dmg: 16, rate: 2.6, speed: 38, splash: 3, vehicle: true },
    special: { name: 'Missile Barrage', kind: 'barrage', cost: 45, desc: 'Launch a swarm of ten homing missiles at every enemy in range.' },
    unlockAfter: 10,
  },
  {
    id: 'granite',
    name: 'Granite',
    title: 'Siege Breaker',
    vehicleName: 'Battle tank',
    blurb: 'Slow, unstoppable armour. A heavy cannon that shells crowds and a quake-making ground slam.',
    model: graniteModel,
    scale: 1.05,
    color: '#6f9a3a',
    bars: { hp: 1, speed: 0.3, power: 1, range: 0.8 },
    hp: 230,
    walk: 5.8,
    run: 9.5,
    vehicleSpeed: 24,
    jump: 9.5,
    flies: false,
    armor: 0.3,
    melee: { name: 'Pile Fists', dmg: 30, range: 3.2, arc: 2, speed: 0.8 },
    ranged: { name: 'Heavy Cannon', kind: 'heavy', dmg: 40, rate: 1.1, speed: 45, splash: 5, vehicle: true },
    special: { name: 'Ground Slam', kind: 'slam', cost: 50, desc: 'Leap and crash down, sending a shockwave that flattens everything around you.' },
    unlockAfter: 25,
  },
];

export const heroById = (id: string): HeroDef => HEROES.find((h) => h.id === id) ?? HEROES[0];
