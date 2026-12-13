import type { ModelDef, V3 } from '../render/ModelKit';
import {
  cryoColossusModel,
  duneReaverModel,
  forgemasterModel,
  hydraModel,
  magmawModel,
  overseerModel,
  sandstormModel,
  scrapjawModel,
  vexorModel,
  wyrmModel,
} from '../render/bossModels';

/**
 * Boss attack library (implemented in entities/Boss.ts):
 *  slam      leap onto the player, crater + jumpable shockwave
 *  stomp     quick close-range stomp (used automatically when the player hugs the boss)
 *  shockwave 3–4 expanding ground rings — jump over them
 *  charge    telegraphed line dash; hitting a wall stuns the boss (damage window)
 *  fan       aimed bolt volleys
 *  spiral    rotating bullet-hell arms
 *  nova      expanding rings of slow orbs
 *  mortar    lobbed shells on telegraphed spots around the player
 *  meteor    sky strikes across the arena
 *  laser     charge-up then a sweeping beam — jump over it
 *  homing    slow seeking orbs
 *  spikes    ground eruptions travelling toward the player
 *  summon    calls Dreadforge reinforcements
 *  dive      (flying) crash down to the ground; stays grounded & vulnerable for a while
 */
export type MoveId = 'slam' | 'stomp' | 'shockwave' | 'charge' | 'fan' | 'spiral' | 'nova' | 'mortar' | 'meteor' | 'laser' | 'homing' | 'spikes' | 'summon' | 'dive';

export interface BossDef {
  name: string;
  title: string;
  model: () => ModelDef;
  scale: number;
  /** Collision / hit radius and height in world units. */
  radius: number;
  height: number;
  baseHp: number;
  /** Walk speed (0 = stationary turret boss). */
  speed: number;
  /** Hover height for flying bosses. */
  hover?: number;
  /** Projectile / effect colour. */
  color: number;
  /** Weak points in model space (robot pose) — glowing parts; hits there deal ×2.5. */
  weak: V3[];
  /** Weak points while in vehicle (tank) form. */
  weakVehicle?: V3[];
  /** Projectile origins in model space. */
  muzzles: V3[];
  muzzlesVehicle?: V3[];
  /** Move pool per phase (phases start at 100%, 66%, 33% HP). */
  phases: [MoveId[], MoveId[], MoveId[]];
  /** Moves usable in vehicle form (transforming boss only). */
  vehicleMoves?: MoveId[];
  transforms?: boolean;
  /** Banner lines when entering phase 2 / 3. */
  taunts: [string, string];
  /** Idle animation style. */
  gait: 'biped' | 'crawler' | 'float' | 'static';
}

export const BOSSES: BossDef[] = [
  {
    name: 'Scrapjaw the Crusher',
    title: 'Junkyard tyrant of the ruined city',
    model: scrapjawModel,
    scale: 2.4,
    radius: 4.2,
    height: 9.5,
    baseHp: 1900,
    speed: 7,
    color: 0xff5a20,
    weak: [
      [0, 2.55, -1.1],
      [0, 3.67, 0.6],
    ],
    muzzles: [[0, 3.4, 1.0]],
    phases: [
      ['slam', 'fan', 'shockwave'],
      ['slam', 'fan', 'shockwave', 'charge', 'summon'],
      ['slam', 'fan', 'shockwave', 'charge', 'summon', 'spikes'],
    ],
    taunts: ['Scrapjaw tears off its armour plates!', 'Scrapjaw goes berserk!'],
    gait: 'biped',
  },
  {
    name: 'Dune Reaver',
    title: 'The stinger beneath the sands',
    model: duneReaverModel,
    scale: 2.2,
    radius: 4.5,
    height: 8,
    baseHp: 2000,
    speed: 9,
    color: 0xff8a1a,
    weak: [
      [0, 4.7, -2.05],
      [0, 1.8, 2.2],
    ],
    muzzles: [[0, 4.7, -1.8]],
    phases: [
      ['charge', 'fan', 'spikes'],
      ['charge', 'fan', 'spikes', 'mortar', 'summon'],
      ['charge', 'fan', 'spikes', 'mortar', 'summon', 'spiral'],
    ],
    taunts: ['The Reaver burrows its rage into the dunes!', 'Venom floods the Reaver’s stinger!'],
    gait: 'crawler',
  },
  {
    name: 'Cryo Colossus',
    title: 'Frozen sentinel of the ice base',
    model: cryoColossusModel,
    scale: 2.3,
    radius: 4,
    height: 10,
    baseHp: 2100,
    speed: 5.5,
    color: 0x6ff8ff,
    weak: [
      [0, 2.8, 0.9],
      [0, 4.13, 0.52],
    ],
    muzzles: [[0, 2.8, 1.2]],
    phases: [
      ['slam', 'nova', 'shockwave'],
      ['slam', 'nova', 'shockwave', 'homing', 'summon'],
      ['slam', 'nova', 'shockwave', 'homing', 'summon', 'laser'],
    ],
    taunts: ['The Colossus cracks — cold light pours out!', 'Absolute zero!'],
    gait: 'biped',
  },
  {
    name: 'Magmaw',
    title: 'The devouring furnace',
    model: magmawModel,
    scale: 2.4,
    radius: 4.6,
    height: 8,
    baseHp: 2300,
    speed: 6.5,
    color: 0xff6a10,
    weak: [
      [0.8, 3.42, -1.4],
      [-0.8, 3.42, -1.4],
      [0, 1.7, 1.4],
    ],
    muzzles: [[0, 1.9, 2.6]],
    phases: [
      ['charge', 'mortar', 'spikes'],
      ['charge', 'mortar', 'spikes', 'meteor', 'summon'],
      ['charge', 'mortar', 'spikes', 'meteor', 'summon', 'laser'],
    ],
    taunts: ['Magmaw’s vents flare white-hot!', 'The furnace erupts!'],
    gait: 'crawler',
  },
  {
    name: 'Orbital Overseer',
    title: 'The eye that watches the station',
    model: overseerModel,
    scale: 2.0,
    radius: 4,
    height: 9,
    baseHp: 2300,
    speed: 6,
    hover: 4,
    color: 0xc070ff,
    weak: [[0, 3.4, 1.45]],
    muzzles: [[0, 3.4, 1.8]],
    phases: [
      ['laser', 'spiral', 'homing', 'dive'],
      ['laser', 'spiral', 'homing', 'dive', 'summon', 'nova'],
      ['laser', 'spiral', 'homing', 'dive', 'summon', 'nova', 'fan'],
    ],
    taunts: ['The Overseer’s rings spin faster!', 'Total surveillance!'],
    gait: 'float',
  },
  {
    name: 'Hydra Bastion',
    title: 'Three-headed siege fortress',
    model: hydraModel,
    scale: 2.0,
    radius: 5,
    height: 12,
    baseHp: 2600,
    speed: 0,
    color: 0xff2a3a,
    weak: [
      [0, 5.72, 1.82],
      [2.06, 5.72, 1.72],
      [-2.06, 5.72, 1.72],
    ],
    muzzles: [
      [0, 5.35, 2.8],
      [2.4, 5.35, 2.6],
      [-2.4, 5.35, 2.6],
    ],
    phases: [
      ['fan', 'mortar', 'laser'],
      ['fan', 'mortar', 'laser', 'summon', 'homing'],
      ['fan', 'mortar', 'laser', 'summon', 'homing', 'spiral', 'spikes'],
    ],
    taunts: ['All three heads lock on!', 'The Bastion overloads its guns!'],
    gait: 'static',
  },
  {
    name: 'Sandstorm Titan',
    title: 'The howling giant of the canyon',
    model: sandstormModel,
    scale: 2.3,
    radius: 3.8,
    height: 11,
    baseHp: 2500,
    speed: 7.5,
    color: 0xffd24a,
    weak: [
      [0, 3.3, -1.2],
      [0, 4.6, 0.42],
    ],
    muzzles: [[0, 4.6, 0.8]],
    phases: [
      ['charge', 'spiral', 'fan'],
      ['charge', 'spiral', 'fan', 'summon', 'shockwave'],
      ['charge', 'spiral', 'fan', 'summon', 'shockwave', 'meteor', 'laser'],
    ],
    taunts: ['The turbine screams — the storm rises!', 'The Titan becomes the storm!'],
    gait: 'biped',
  },
  {
    name: 'Frostbite Wyrm',
    title: 'Winged terror of the glacier',
    model: wyrmModel,
    scale: 2.1,
    radius: 4.2,
    height: 9,
    baseHp: 2700,
    speed: 8,
    color: 0x6ff8ff,
    weak: [
      [0, 3.42, -1.6],
      [0, 3.85, 4.72],
    ],
    muzzles: [[0, 3.85, 5.0]],
    phases: [
      ['laser', 'charge', 'nova'],
      ['laser', 'charge', 'nova', 'slam', 'summon'],
      ['laser', 'charge', 'nova', 'slam', 'summon', 'spikes', 'homing'],
    ],
    taunts: ['The Wyrm spreads its frozen wings!', 'Blizzard incoming!'],
    gait: 'crawler',
  },
  {
    name: 'Inferno Forgemaster',
    title: 'Smith of the Dreadforge army',
    model: forgemasterModel,
    scale: 2.4,
    radius: 4.3,
    height: 10.5,
    baseHp: 2900,
    speed: 6,
    color: 0xff7a1a,
    weak: [
      [0, 2.45, 1.0],
      [0, 4.05, 0.67],
    ],
    muzzles: [[0, 2.45, 1.4]],
    phases: [
      ['slam', 'shockwave', 'mortar'],
      ['slam', 'shockwave', 'mortar', 'meteor', 'summon'],
      ['slam', 'shockwave', 'mortar', 'meteor', 'summon', 'spikes', 'laser', 'charge'],
    ],
    taunts: ['The Forgemaster stokes the furnace!', 'The forge burns everything!'],
    gait: 'biped',
  },
  {
    name: 'Warlord Vexor',
    title: 'Silver siege tyrant of the Dreadforge',
    model: vexorModel,
    scale: 2.4,
    radius: 4,
    height: 9.5,
    baseHp: 3000,
    speed: 7,
    color: 0xff2d55,
    weak: [[0, 2.35, 0.86]],
    weakVehicle: [[0, 1.85, 0.2]],
    muzzles: [[-1.32, 2.6, 2.2]],
    muzzlesVehicle: [[-0.1, 2.15, 2.6]],
    phases: [
      ['charge', 'fan', 'mortar', 'slam', 'laser'],
      ['charge', 'fan', 'mortar', 'slam', 'laser', 'summon', 'homing', 'spiral'],
      ['charge', 'fan', 'mortar', 'slam', 'laser', 'summon', 'homing', 'spiral', 'spikes', 'nova', 'meteor'],
    ],
    vehicleMoves: ['charge', 'fan', 'mortar', 'spiral', 'meteor'],
    transforms: true,
    taunts: ['“You fight well, Vanguard. It changes nothing.”', '“I will forge your sparks into my crown!”'],
    gait: 'biped',
  },
];

export const BOSS_NAMES = BOSSES.map((b) => b.name);
export const bossFor = (n: number) => BOSSES[Math.max(0, Math.min(9, Math.ceil(n / 10) - 1))];
export const bossName = (n: number) => bossFor(n).name;
