import type { ModelDef } from '../render/ModelKit';
import { bastionModel, colossusModel, dashModel, emberModel, graniteModel, novaModel, talonModel, wraithModel, type Pal } from '../render/heroModels';

export type HeroId = 'bastion' | 'dash' | 'talon' | 'granite' | 'ember' | 'wraith' | 'colossus' | 'nova';
export type Tier = 'Common' | 'Rare' | 'Epic' | 'Legendary';
export type RangedKind = 'cannon' | 'twin' | 'missile' | 'heavy' | 'rifle' | 'flame' | 'beam';
/**
 * Active skill behaviours (implemented in entities/Combat.ts):
 *  charge  rush forward, hitting and stunning everything in the way
 *  pulse   instant (or ticking) shockwave around the hero
 *  leap    jump and crash down with a crater
 *  volley  a salvo of homing missiles or shells
 *  cone    a spray in front of the hero (flame, gale)
 *  lance   a piercing beam/shot along the aim
 *  aura    timed damage reduction + damaging field
 *  shield  timed overshield that absorbs damage
 *  cloak   invisibility: enemies lose track, next hits deal bonus damage
 *  heal    restore HP to the hero and to allies/objectives nearby
 */
export type SkillKind = 'charge' | 'pulse' | 'leap' | 'volley' | 'cone' | 'lance' | 'aura' | 'shield' | 'cloak' | 'heal';

export interface SkillParams {
  /** Damage multiplier (× melee damage, or × ranged damage for volley/lance). */
  dmg?: number;
  r?: number;
  speed?: number;
  dur?: number;
  n?: number;
  ticks?: number;
  stun?: number;
  knock?: number;
  launch?: number;
  color?: number;
  /** Damage reduction (aura). */
  dr?: number;
  /** Heal / shield as a fraction of max HP. */
  amount?: number;
  len?: number;
  width?: number;
  angle?: number;
  proj?: 'missile' | 'shell';
  /** Charge: semi-transparent blink. */
  blink?: boolean;
  /** Usable in vehicle mode. */
  vehicle?: boolean;
}

export interface ActiveSkill {
  name: string;
  icon: string;
  kind: SkillKind;
  cost: number;
  cd: number;
  desc: string;
  p: SkillParams;
}

export interface PassiveMods {
  hp?: number;
  dmg?: number;
  melee?: number;
  ranged?: number;
  speed?: number;
  vehicle?: number;
  armor?: number;
  regen?: number;
  crit?: number;
  lifesteal?: number;
  cdr?: number;
  dodge?: number;
}

export interface PassiveSkill {
  name: string;
  icon: string;
  desc: string;
  mods: PassiveMods;
}

export interface Skin {
  name: string;
  cost: number;
  pal: Pal;
}

export interface HeroDef {
  id: HeroId;
  name: string;
  tier: Tier;
  role: string;
  title: string;
  vehicleName: string;
  bio: string;
  model: (pal: Pal) => ModelDef;
  skins: Skin[];
  scale: number;
  /** UI colour (CSS). */
  color: string;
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
  passives: [PassiveSkill, PassiveSkill];
  actives: [ActiveSkill, ActiveSkill];
  /** Unlocked automatically on reaching this level… */
  unlockLevel: number;
  /** …or bought early with Spark Cores. */
  coreCost: number;
}

const pal = (pri: number, sec: number, dark: number, chrome: number, glow: number, visor: number, glass: number): Pal => ({ pri, sec, dark, chrome, glow, visor, glass });

export const HEROES: HeroDef[] = [
  {
    id: 'bastion',
    name: 'Bastion',
    tier: 'Legendary',
    role: 'Leader · Defender',
    title: 'Vanguard Commander',
    vehicleName: 'Cab-over hauler',
    bio: 'The Vanguard’s steady heart. Bastion plants a tower shield, swings a storm hammer, and never leaves a teammate behind.',
    model: bastionModel,
    skins: [
      { name: 'Vanguard Teal', cost: 0, pal: pal(0x1f8f8c, 0xf0a020, 0x23272d, 0xb9c3c9, 0xffc040, 0x7ff6ff, 0x9fe9ff) },
      { name: 'Night Convoy', cost: 60, pal: pal(0x2a3448, 0x8fb4ff, 0x14171d, 0x9aa6b8, 0x6fa8ff, 0xbfe0ff, 0x6fa8ff) },
      { name: 'Desert Freight', cost: 120, pal: pal(0xc9a46a, 0x7a3d22, 0x2b231c, 0xe0d2b0, 0xff7a30, 0xffd08a, 0xffb070) },
    ],
    scale: 1,
    color: '#2fd0c8',
    bars: { hp: 0.9, speed: 0.5, power: 0.8, range: 0.5 },
    hp: 180,
    walk: 7,
    run: 12,
    vehicleSpeed: 34,
    jump: 11,
    flies: false,
    armor: 0.15,
    melee: { name: 'Storm Hammer', dmg: 26, range: 3.6, arc: 2.2, speed: 0.95 },
    ranged: { name: 'Arm Cannon', kind: 'cannon', dmg: 14, rate: 3, speed: 55, splash: 0, vehicle: false },
    passives: [
      { name: 'Commander’s Resolve', icon: '⬢', desc: '+15% max HP and +10% armour.', mods: { hp: 0.15, armor: 0.1 } },
      { name: 'Rally Banner', icon: '✶', desc: '+10% damage with every weapon.', mods: { dmg: 0.1 } },
    ],
    actives: [
      { name: 'Shield Charge', icon: '⛨', kind: 'charge', cost: 35, cd: 6, desc: 'Charge behind the tower shield, smashing and stunning everything in the way.', p: { speed: 27, dur: 0.6, dmg: 2, stun: 1.2, knock: 24, color: 0x55e6ff } },
      { name: 'Hammerfall', icon: '⚒', kind: 'pulse', cost: 45, cd: 10, desc: 'Slam the hammer down: a quake that launches every enemy around you.', p: { r: 7.5, dmg: 2.6, launch: 12, knock: 14, color: 0xffc040 } },
    ],
    unlockLevel: 1,
    coreCost: 0,
  },
  {
    id: 'dash',
    name: 'Dash',
    tier: 'Common',
    role: 'Scout · Assassin',
    title: 'Lightning Scout',
    vehicleName: 'Low coupe',
    bio: 'A featherweight frame built for speed. Dash slips through enemy lines on twin wrist blades and is gone before the sparks land.',
    model: dashModel,
    skins: [
      { name: 'Lime Streak', cost: 0, pal: pal(0x8fe23a, 0x1a1d22, 0x0f1114, 0xc8d0d8, 0xb6ff3a, 0x7cffd0, 0x335a2a) },
      { name: 'Ice Runner', cost: 60, pal: pal(0x9fe6ff, 0x203040, 0x111820, 0xdbe8f0, 0x5ad8ff, 0xffffff, 0x3a6a8a) },
      { name: 'Sunset Rally', cost: 120, pal: pal(0xff5a3c, 0x2a1830, 0x140c18, 0xf0c8b0, 0xffb040, 0xfff0a0, 0x6a2a3a) },
    ],
    scale: 0.95,
    color: '#9be84a',
    bars: { hp: 0.4, speed: 1, power: 0.55, range: 0.6 },
    hp: 110,
    walk: 8.5,
    run: 15,
    vehicleSpeed: 46,
    jump: 12,
    flies: false,
    armor: 0,
    melee: { name: 'Wrist Blades', dmg: 15, range: 3, arc: 2, speed: 1.4 },
    ranged: { name: 'Twin Blasters', kind: 'twin', dmg: 7, rate: 9, speed: 70, splash: 0, vehicle: false },
    passives: [
      { name: 'Slipstream', icon: '≫', desc: '+12% move speed and +20% vehicle speed.', mods: { speed: 0.12, vehicle: 0.2 } },
      { name: 'Edge Runner', icon: '✧', desc: '+15% critical hit chance.', mods: { crit: 0.15 } },
    ],
    actives: [
      { name: 'Blade Dash', icon: '⚡', kind: 'charge', cost: 25, cd: 4, desc: 'Blink forward in a streak of light, invulnerable, cutting everything you pass.', p: { speed: 58, dur: 0.26, dmg: 1.7, stun: 0.6, knock: 6, blink: true, color: 0xb6ff3a } },
      { name: 'Cyclone Edge', icon: '✺', kind: 'pulse', cost: 30, cd: 7, desc: 'Spin on the spot, slicing all nearby enemies four times.', p: { r: 5, dmg: 0.9, ticks: 4, dur: 0.6, knock: 6, color: 0xb6ff3a } },
    ],
    unlockLevel: 5,
    coreCost: 40,
  },
  {
    id: 'talon',
    name: 'Talon',
    tier: 'Epic',
    role: 'Aerial Striker',
    title: 'Shadow of the Sky',
    vehicleName: 'Stealth jet (flies)',
    bio: 'Swept wings fold into a cape on the ground and snap open in the air. Talon rains missile volleys from places radar never looks.',
    model: talonModel,
    skins: [
      { name: 'Graphite Violet', cost: 0, pal: pal(0x3c4049, 0x7a3cff, 0x1b1c22, 0x9aa0aa, 0xc77dff, 0xe0b0ff, 0x8a5aff) },
      { name: 'Arctic Wing', cost: 60, pal: pal(0xe8edf2, 0x3a7cff, 0x2a3240, 0xb8c4d0, 0x5ac8ff, 0xc0f0ff, 0x5ac8ff) },
      { name: 'Crimson Ace', cost: 120, pal: pal(0x5a1a22, 0xffb030, 0x1a0c10, 0xc8a890, 0xff5030, 0xffe080, 0xff8040) },
    ],
    scale: 0.95,
    color: '#a971ff',
    bars: { hp: 0.4, speed: 0.8, power: 0.65, range: 1 },
    hp: 105,
    walk: 7.5,
    run: 13,
    vehicleSpeed: 40,
    jump: 13,
    flies: true,
    armor: 0,
    melee: { name: 'Wing Talons', dmg: 16, range: 3, arc: 2.4, speed: 1.15 },
    ranged: { name: 'Seeker Missiles', kind: 'missile', dmg: 16, rate: 2.6, speed: 38, splash: 3, vehicle: true },
    passives: [
      { name: 'Stealth Coating', icon: '◈', desc: 'Dodge-roll recharges 35% faster.', mods: { dodge: 0.35 } },
      { name: 'Predator Lock', icon: '⌖', desc: '+20% ranged damage.', mods: { ranged: 0.2 } },
    ],
    actives: [
      { name: 'Missile Volley', icon: '➹', kind: 'volley', cost: 40, cd: 8, desc: 'Launch ten seeker missiles at every enemy in range. Works in jet mode too.', p: { n: 10, dmg: 1.3, proj: 'missile', vehicle: true } },
      { name: 'Wing Gale', icon: '❖', kind: 'cone', cost: 30, cd: 6, desc: 'Snap the wings open: a razor gust that hurls enemies away.', p: { r: 9, angle: 1.5, dmg: 1.6, knock: 20, dur: 0.3, ticks: 1, color: 0xc77dff } },
    ],
    unlockLevel: 10,
    coreCost: 80,
  },
  {
    id: 'granite',
    name: 'Granite',
    tier: 'Rare',
    role: 'Siege · Artillery',
    title: 'Siege Breaker',
    vehicleName: 'Tracked siege tank',
    bio: 'Slow, stubborn and armoured like a bunker. Granite’s rotating shoulder cannon levels fortifications while its fists level everything else.',
    model: graniteModel,
    skins: [
      { name: 'Olive Bronze', cost: 0, pal: pal(0x5b6b2e, 0xa57a3a, 0x24261f, 0xb0a888, 0xff9a30, 0xffd070, 0xff9a30) },
      { name: 'Urban Grey', cost: 60, pal: pal(0x6a6f78, 0xd0d4da, 0x23252a, 0xa8aeb6, 0x60e0ff, 0xa0f0ff, 0x60e0ff) },
      { name: 'Sandstorm', cost: 120, pal: pal(0xc8a870, 0x6a4a2a, 0x2a2018, 0xd8c8a0, 0xff6a2a, 0xffc080, 0xff6a2a) },
    ],
    scale: 1.05,
    color: '#a5b04a',
    bars: { hp: 1, speed: 0.3, power: 1, range: 0.8 },
    hp: 235,
    walk: 5.8,
    run: 9.5,
    vehicleSpeed: 24,
    jump: 9.5,
    flies: false,
    armor: 0.25,
    melee: { name: 'Pile Fists', dmg: 30, range: 3.2, arc: 2, speed: 0.8 },
    ranged: { name: 'Shoulder Cannon', kind: 'heavy', dmg: 40, rate: 1.1, speed: 45, splash: 5, vehicle: true },
    passives: [
      { name: 'Reinforced Hull', icon: '▣', desc: '+10% max HP and +15% armour.', mods: { hp: 0.1, armor: 0.15 } },
      { name: 'Siege Mode', icon: '⊕', desc: '+25% ranged damage.', mods: { ranged: 0.25 } },
    ],
    actives: [
      { name: 'Ground Slam', icon: '⬇', kind: 'leap', cost: 45, cd: 9, desc: 'Leap and crash down, sending out a shockwave that flattens everything nearby.', p: { r: 9, dmg: 2.6, launch: 18, knock: 12, color: 0xff9a30 } },
      { name: 'Cannon Barrage', icon: '☄', kind: 'volley', cost: 40, cd: 8, desc: 'The shoulder cannon fires six high-arc shells at the nearest enemies.', p: { n: 6, dmg: 0.9, proj: 'shell', vehicle: true } },
    ],
    unlockLevel: 20,
    coreCost: 140,
  },
  {
    id: 'ember',
    name: 'Ember',
    tier: 'Rare',
    role: 'Support · Fire',
    title: 'Rescue Firebrand',
    vehicleName: 'Crash-tender truck',
    bio: 'First into every blaze and last out. Ember scorches attackers with a shoulder flame-nozzle and patches up whatever the Dreadforge breaks.',
    model: emberModel,
    skins: [
      { name: 'Rescue Orange', cost: 0, pal: pal(0xff7a1a, 0xeef0f2, 0x2a2c31, 0xc0c6cc, 0xffd24a, 0xa0f0ff, 0x9fe0ff) },
      { name: 'Wildfire', cost: 60, pal: pal(0xb02020, 0x2a2a2e, 0x121214, 0xd0a080, 0xff6a20, 0xffe060, 0xff9a40) },
      { name: 'Coolant', cost: 120, pal: pal(0x2aa0c8, 0xf0f4f8, 0x1c2630, 0xc0d0dc, 0x60ffe0, 0xe0ffff, 0x60ffe0) },
    ],
    scale: 1,
    color: '#ff8a2a',
    bars: { hp: 0.7, speed: 0.6, power: 0.7, range: 0.45 },
    hp: 160,
    walk: 7,
    run: 12,
    vehicleSpeed: 32,
    jump: 11,
    flies: false,
    armor: 0.1,
    melee: { name: 'Pry Bar', dmg: 20, range: 3.2, arc: 2, speed: 1.05 },
    ranged: { name: 'Flame Nozzle', kind: 'flame', dmg: 3.2, rate: 14, speed: 26, splash: 0, vehicle: false },
    passives: [
      { name: 'Rescue Protocol', icon: '✚', desc: 'Every hit repairs you for 4% of the damage dealt.', mods: { lifesteal: 0.04 } },
      { name: 'Heat Shield', icon: '♨', desc: '+10% armour and +25% energy regeneration.', mods: { armor: 0.1, regen: 0.25 } },
    ],
    actives: [
      { name: 'Flame Burst', icon: '🔥', kind: 'cone', cost: 30, cd: 5, desc: 'A roaring cone of fire that burns everything in front of you for a second.', p: { r: 8, angle: 1.1, dmg: 0.5, ticks: 8, dur: 0.9, knock: 2, color: 0xff7a1a } },
      { name: 'Restore Pulse', icon: '✙', kind: 'heal', cost: 50, cd: 14, desc: 'Heal 35% of your HP and repair allies, convoys and beacons nearby.', p: { amount: 0.35, r: 14, color: 0x60ff9a } },
    ],
    unlockLevel: 35,
    coreCost: 220,
  },
  {
    id: 'wraith',
    name: 'Wraith',
    tier: 'Epic',
    role: 'Sniper · Infiltrator',
    title: 'The Silent Line',
    vehicleName: 'Sleek motorbike',
    bio: 'A whisper in black and cyan. Wraith vanishes from sensors, lines up a rail shot from half a map away and rides off before the echo.',
    model: wraithModel,
    skins: [
      { name: 'Black Cyan', cost: 0, pal: pal(0x1a1c22, 0x2ad8ff, 0x0b0c0f, 0x8a939e, 0x2af0ff, 0x2af0ff, 0x2af0ff) },
      { name: 'Ghost White', cost: 60, pal: pal(0xdfe4ea, 0x5a6270, 0x2a2e36, 0xb0b8c4, 0xff4060, 0xff6080, 0xff4060) },
      { name: 'Toxic', cost: 120, pal: pal(0x1e2a1a, 0xa0ff30, 0x0c120a, 0x8a9a80, 0xa0ff30, 0xd0ff80, 0xa0ff30) },
    ],
    scale: 0.95,
    color: '#2ad8ff',
    bars: { hp: 0.35, speed: 0.8, power: 0.8, range: 1 },
    hp: 100,
    walk: 7.8,
    run: 13.5,
    vehicleSpeed: 44,
    jump: 12,
    flies: false,
    armor: 0,
    melee: { name: 'Rifle Butt', dmg: 14, range: 2.9, arc: 1.9, speed: 1.15 },
    ranged: { name: 'Rail Rifle', kind: 'rifle', dmg: 30, rate: 1.4, speed: 120, splash: 0, vehicle: false },
    passives: [
      { name: 'Deadeye', icon: '◎', desc: '+20% critical hit chance.', mods: { crit: 0.2 } },
      { name: 'Ghost Frame', icon: '◌', desc: '+8% speed and dodge recharges 30% faster.', mods: { speed: 0.08, dodge: 0.3 } },
    ],
    actives: [
      { name: 'Phase Cloak', icon: '◐', kind: 'cloak', cost: 35, cd: 12, desc: 'Turn invisible for 5 s. Enemies lose you; your next hits deal +60% damage.', p: { dur: 5 } },
      { name: 'Rail Shot', icon: '➶', kind: 'lance', cost: 40, cd: 7, desc: 'A charged rail round that pierces every enemy in a long line.', p: { len: 70, width: 1.3, dmg: 3.5, color: 0x2af0ff } },
    ],
    unlockLevel: 50,
    coreCost: 320,
  },
  {
    id: 'colossus',
    name: 'Colossus',
    tier: 'Legendary',
    role: 'Brawler · Tank',
    title: 'The Deep Drill',
    vehicleName: 'Tracked mining rig',
    bio: 'Built to tunnel through mountains, Colossus treats Dreadforge armour as softer rock. A huge drill fist, a shovel claw, and an armour aura that shrugs off artillery.',
    model: colossusModel,
    skins: [
      { name: 'Ore Gold', cost: 0, pal: pal(0x7d838c, 0xe0b030, 0x2a2c30, 0xc9ccd1, 0xffcc33, 0xffe080, 0xffcc33) },
      { name: 'Magma Core', cost: 60, pal: pal(0x3a2a28, 0xff5a20, 0x161010, 0x8a7a70, 0xff7a20, 0xffc060, 0xff7a20) },
      { name: 'Crystal Mine', cost: 120, pal: pal(0x4a4a6a, 0x80f0ff, 0x1c1c2a, 0xb0b0d0, 0xb080ff, 0xe0d0ff, 0xb080ff) },
    ],
    scale: 1.08,
    color: '#e0b030',
    bars: { hp: 1, speed: 0.35, power: 1, range: 0.35 },
    hp: 260,
    walk: 5.6,
    run: 9.5,
    vehicleSpeed: 26,
    jump: 9.5,
    flies: false,
    armor: 0.2,
    melee: { name: 'Drill Fist', dmg: 34, range: 3.6, arc: 2.1, speed: 0.78 },
    ranged: { name: 'Ore Launcher', kind: 'heavy', dmg: 26, rate: 1.4, speed: 40, splash: 4, vehicle: true },
    passives: [
      { name: 'Bedrock', icon: '⛰', desc: '+25% max HP and +10% armour.', mods: { hp: 0.25, armor: 0.1 } },
      { name: 'Heavy Hitter', icon: '✊', desc: '+20% melee damage.', mods: { melee: 0.2 } },
    ],
    actives: [
      { name: 'Drill Rush', icon: '⟿', kind: 'charge', cost: 35, cd: 7, desc: 'Spin up the drill and bulldoze forward, grinding through every enemy.', p: { speed: 22, dur: 0.85, dmg: 2.4, stun: 0.8, knock: 16, color: 0xffcc33 } },
      { name: 'Ironclad Aura', icon: '⛊', kind: 'aura', cost: 45, cd: 14, desc: 'For 6 s take 50% less damage and grind nearby enemies with a shockfield.', p: { dur: 6, dr: 0.5, r: 5.5, dmg: 0.35, color: 0xffcc33 } },
    ],
    unlockLevel: 70,
    coreCost: 450,
  },
  {
    id: 'nova',
    name: 'Nova',
    tier: 'Legendary',
    role: 'Support · Energy',
    title: 'Prism of the Vanguard',
    vehicleName: 'Hover-craft',
    bio: 'Fast, graceful and blinding. Nova channels a halo emitter into prism beams and wraps the battlefield in shimmering overshields.',
    model: novaModel,
    skins: [
      { name: 'Pearl Magenta', cost: 0, pal: pal(0xece6f0, 0xe0359a, 0x2a2433, 0xd6d0dc, 0xff5ad6, 0xffb0f0, 0xff8ae0) },
      { name: 'Aurora', cost: 60, pal: pal(0x1a2a3a, 0x30ffb0, 0x0c141c, 0x90b0c0, 0x30ffd0, 0xb0fff0, 0x30ffd0) },
      { name: 'Solar Flare', cost: 120, pal: pal(0xfff0d0, 0xff8a00, 0x3a2a1a, 0xe0d0b0, 0xffd040, 0xfff0a0, 0xffd040) },
    ],
    scale: 0.95,
    color: '#ff5ad6',
    bars: { hp: 0.5, speed: 0.95, power: 0.75, range: 0.85 },
    hp: 125,
    walk: 8.2,
    run: 14.5,
    vehicleSpeed: 44,
    jump: 12.5,
    flies: false,
    armor: 0.05,
    melee: { name: 'Prism Palms', dmg: 17, range: 3, arc: 2.2, speed: 1.2 },
    ranged: { name: 'Halo Beam', kind: 'beam', dmg: 6, rate: 10, speed: 90, splash: 0, vehicle: true },
    passives: [
      { name: 'Overcharge', icon: '⚛', desc: '+40% energy regeneration.', mods: { regen: 0.4 } },
      { name: 'Flux Field', icon: '⌬', desc: 'Skills recharge 20% faster.', mods: { cdr: 0.2 } },
    ],
    actives: [
      { name: 'Prism Beam', icon: '✦', kind: 'lance', cost: 35, cd: 6, desc: 'Channel a searing beam that burns everything along its path for a second.', p: { len: 45, width: 1.6, dmg: 0.9, ticks: 6, dur: 0.9, color: 0xff5ad6 } },
      { name: 'Overshield', icon: '⬡', kind: 'shield', cost: 45, cd: 14, desc: 'Wrap yourself in a shield worth 60% of your HP for 8 s.', p: { amount: 0.6, dur: 8, color: 0xff8ae0 } },
    ],
    unlockLevel: 90,
    coreCost: 600,
  },
];

export const heroById = (id: string): HeroDef => HEROES.find((h) => h.id === id) ?? HEROES[0];

/** Old (v1.x) hero ids → new roster, for saves. */
export const LEGACY_HERO: Record<string, HeroId> = { titan: 'bastion', volt: 'dash', skyhawk: 'talon', granite: 'granite' };

/** Combined passive modifiers of a hero. */
export function heroMods(h: HeroDef): Required<PassiveMods> {
  const m: Required<PassiveMods> = { hp: 0, dmg: 0, melee: 0, ranged: 0, speed: 0, vehicle: 0, armor: 0, regen: 0, crit: 0, lifesteal: 0, cdr: 0, dodge: 0 };
  for (const p of h.passives) for (const k of Object.keys(p.mods) as (keyof PassiveMods)[]) m[k] += p.mods[k] ?? 0;
  return m;
}

export const TIER_COLOR: Record<Tier, string> = { Common: '#9aa6b2', Rare: '#3aa0ff', Epic: '#b05aff', Legendary: '#ffb020' };
