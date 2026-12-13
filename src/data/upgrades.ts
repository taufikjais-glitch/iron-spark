export type UpgradeId = 'hp' | 'dmg' | 'speed' | 'energy' | 'combo4' | 'aerial' | 'spin';

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  desc: string;
  icon: string;
  max: number;
  /** Cost of buying the next rank (rank = current level, 0-based). */
  cost: (rank: number) => { xp: number; cores: number };
  /** Human-readable effect for the next rank. */
  effect: (rank: number) => string;
}

export const UPGRADES: UpgradeDef[] = [
  {
    id: 'hp', name: 'Reinforced Plating', icon: '⬢', desc: 'Maximum health for every hero.', max: 10,
    cost: (r) => ({ xp: 150 + 140 * r, cores: 2 + 2 * r }), effect: (r) => `+${(r + 1) * 10}% HP`,
  },
  {
    id: 'dmg', name: 'Spark Amplifier', icon: '✦', desc: 'All melee, ranged and special damage.', max: 10,
    cost: (r) => ({ xp: 180 + 160 * r, cores: 3 + 2 * r }), effect: (r) => `+${(r + 1) * 8}% damage`,
  },
  {
    id: 'speed', name: 'Servo Overdrive', icon: '➤', desc: 'Movement and vehicle top speed.', max: 5,
    cost: (r) => ({ xp: 200 + 200 * r, cores: 3 + 3 * r }), effect: (r) => `+${(r + 1) * 4}% speed`,
  },
  {
    id: 'energy', name: 'Core Capacitor', icon: 'ϟ', desc: 'Energy capacity and regeneration for specials.', max: 5,
    cost: (r) => ({ xp: 200 + 220 * r, cores: 4 + 3 * r }), effect: (r) => `+${(r + 1) * 12}% energy`,
  },
  {
    id: 'combo4', name: 'Combo: Spark Uppercut', icon: '⇡', desc: 'Adds a 4th melee hit that launches enemies into the air.', max: 1,
    cost: () => ({ xp: 500, cores: 8 }), effect: () => 'Unlock 4-hit combo',
  },
  {
    id: 'aerial', name: 'Combo: Meteor Drop', icon: '⇣', desc: 'Attack in mid-air to crash down with a shockwave.', max: 1,
    cost: () => ({ xp: 900, cores: 14 }), effect: () => 'Unlock aerial slam',
  },
  {
    id: 'spin', name: 'Combo: Cyclone Spin', icon: '↻', desc: 'Keep holding attack after a swing to spin and hit everything around you.', max: 1,
    cost: () => ({ xp: 1400, cores: 20 }), effect: () => 'Unlock spin attack',
  },
];
