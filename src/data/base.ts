/** Forge Base buildings (M4). Upgrades cost Spark Cores (◆) + Alloy (⬣) and take real time. */
export type BuildingId = 'workshop' | 'armory' | 'power' | 'medbay' | 'radar' | 'training' | 'turrets';

export interface BuildingDef {
  id: BuildingId;
  name: string;
  icon: string;
  desc: string;
  max: number;
  /** Effect text for a given level. */
  effect: (lvl: number) => string;
  /** Grid position on the isometric base (tile units, centre = 0,0). */
  at: [number, number];
  color: number;
}

export const BUILDINGS: BuildingDef[] = [
  { id: 'workshop', name: 'Workshop', icon: '🔧', desc: 'Hero upgrades. Each level raises the maximum hero rank.', max: 9, effect: (l) => `Hero rank cap ${l + 1}`, at: [-3, -1], color: 0x55e6ff },
  { id: 'armory', name: 'Armory', icon: '⚔', desc: 'Weapon tech for every hero. Unlocks combo moves at levels 2, 4 and 6.', max: 10, effect: (l) => `+${l * 6}% damage${l >= 6 ? ' · all combos' : l >= 4 ? ' · uppercut + meteor drop' : l >= 2 ? ' · 4-hit combo' : ''}`, at: [3, -1], color: 0xff5a3c },
  { id: 'power', name: 'Power Core', icon: '⚡', desc: 'Bigger energy cells and faster regeneration for skills.', max: 10, effect: (l) => `+${l * 10}% energy`, at: [0, -3], color: 0x5ad8ff },
  { id: 'medbay', name: 'Med Bay', icon: '✚', desc: 'Reinforced frames: more maximum HP for every hero.', max: 10, effect: (l) => `+${l * 8}% max HP`, at: [-3, 2], color: 0x60ff9a },
  { id: 'radar', name: 'Radar', icon: '📡', desc: 'Longer minimap range and earlier warning of enemies.', max: 5, effect: (l) => `Minimap range +${l * 15}%`, at: [3, 2], color: 0xffd040 },
  { id: 'training', name: 'Training Hall', icon: '🎯', desc: 'Drills and simulations: more XP from every level.', max: 8, effect: (l) => `+${l * 10}% XP`, at: [0, 3], color: 0xc080ff },
  { id: 'turrets', name: 'Defence Turrets', icon: '🗼', desc: 'Walls and turrets that fight in base-defence waves (every 15 levels).', max: 8, effect: (l) => `${2 + l} turrets · ${100 + l * 25}% turret damage`, at: [0, 0], color: 0xff9a30 },
];

export const buildingById = (id: string) => BUILDINGS.find((b) => b.id === id)!;

/** Cost to go from `lvl` to `lvl + 1`. */
export function buildingCost(lvl: number): { cores: number; alloy: number; secs: number } {
  return { cores: 4 + lvl * 5, alloy: 30 + lvl * 45, secs: 30 + lvl * 75 };
}

/** Cores needed to finish an upgrade now. */
export const speedUpCost = (msLeft: number) => Math.max(1, Math.ceil(msLeft / 30000));

/** Hero rank upgrade cost (Workshop): rank r → r+1. */
export function rankCost(rank: number): { xp: number; alloy: number } {
  return { xp: 150 + rank * rank * 90, alloy: 20 + rank * 30 };
}

/** Base-defence waves happen after every 15th level. */
export const DEFENSE_EVERY = 15;
