import { hashSeed } from '../core/Rng';
import { BIOME_ORDER, type BiomeId } from './biomes';
import type { EnemyType } from './enemies';

export type MissionType = 'generators' | 'rescue' | 'extract' | 'defend' | 'cores' | 'escort' | 'hack' | 'hunt' | 'boss' | 'miniboss' | 'basedefense';
export type LevelKind = 'normal' | 'miniboss' | 'boss';

export const MISSION_ORDER: MissionType[] = ['generators', 'rescue', 'extract', 'defend', 'hack', 'escort', 'hunt', 'cores'];
export const MAX_LEVEL = 100;

/** Boss home biomes, one per chapter (index = chapter - 1). Level 100 = Warlord Vexor in the space station. */
export const BOSS_BIOMES: BiomeId[] = ['city', 'desert', 'ice', 'volcanic', 'space', 'city', 'desert', 'ice', 'volcanic', 'space'];

/** A new enemy type every 10 levels (chapter). */
export const ENEMY_UNLOCKS: { chapter: number; type: EnemyType; fromLevel?: number }[] = [
  { chapter: 1, type: 'grunt' },
  { chapter: 1, type: 'sniper', fromLevel: 3 },
  { chapter: 2, type: 'swarm' },
  { chapter: 3, type: 'brute' },
  { chapter: 4, type: 'bomber' },
  { chapter: 5, type: 'stalker' },
  { chapter: 6, type: 'warden' },
  { chapter: 7, type: 'raider' },
  { chapter: 8, type: 'juggernaut' },
];

export interface LevelConfig {
  n: number;
  chapter: number;
  difficulty: number;
  seed: number;
  kind: LevelKind;
  biome: BiomeId;
  mission: MissionType;
  enemyCount: number;
  maxAlive: number;
  hpMul: number;
  dmgMul: number;
  aggression: number;
  speedMul: number;
  arenaSize: number;
  types: EnemyType[];
  eliteChance: number;
  championShield: boolean;
  generators: number;
  allies: number;
  cores: number;
  defendTime: number;
  escortLength: number;
  /** Timed rescue: seconds before the cages self-destruct. */
  rescueTime: number;
  terminals: number;
  /** Base-defence wave (not a campaign level). */
  defense?: boolean;
  waves: number;
  parTime: number;
  bossHpMul: number;
  rewardXp: number;
  rewardCores: number;
}

/** The single source of truth for all 100 levels (see PLAN.md §4). */
export function levelConfig(n: number): LevelConfig {
  n = Math.max(1, Math.min(MAX_LEVEL, Math.floor(n)));
  const c = Math.ceil(n / 10);
  const d = (n - 1) / 99;
  const kind: LevelKind = n % 10 === 0 ? 'boss' : n % 5 === 0 ? 'miniboss' : 'normal';
  const biome = kind === 'boss' ? BOSS_BIOMES[c - 1] : BIOME_ORDER[(n - 1 + Math.floor((n - 1) / 10)) % 5];
  // every chapter's 8 normal levels cycle through all 8 mission types (shifted by chapter)
  const slot = (n - 1) % 10;
  const idx = slot < 4 ? slot : slot - 1;
  const mission: MissionType = kind === 'boss' ? 'boss' : kind === 'miniboss' ? 'miniboss' : MISSION_ORDER[(idx + c - 1) % MISSION_ORDER.length];
  const types = ENEMY_UNLOCKS.filter((u) => u.chapter <= c && (u.fromLevel ?? 0) <= n).map((u) => u.type);
  const xpBase = 80 + 20 * n;
  const cfg: LevelConfig = {
    n,
    chapter: c,
    difficulty: d,
    seed: hashSeed(n * 7919 + 1337),
    kind,
    biome,
    mission,
    enemyCount: Math.min(48, Math.round(6 + 0.3 * n + 1.2 * c)),
    maxAlive: Math.min(22, 5 + Math.floor(n / 6)),
    hpMul: 1 + 0.045 * (n - 1),
    dmgMul: 1 + 0.03 * (n - 1),
    aggression: 0.35 + 0.6 * d,
    speedMul: 1 + 0.25 * d,
    arenaSize: 150 + 8 * c,
    types,
    eliteChance: c >= 7 ? 0.1 + 0.05 * (c - 7) : 0,
    championShield: c >= 9,
    generators: 3 + Math.floor(c / 3),
    allies: 3 + Math.floor(c / 4),
    cores: 10,
    defendTime: 90,
    escortLength: 90 + 6 * c,
    rescueTime: 70 + (3 + Math.floor(c / 4)) * 22 - c * 2,
    terminals: 3 + Math.floor(c / 4),
    waves: 3 + Math.floor(c / 4),
    parTime: 150 + 4 * c,
    bossHpMul: 1 + 0.35 * (c - 1),
    rewardXp: Math.round(xpBase * (kind === 'boss' ? 1.5 : kind === 'miniboss' ? 1.25 : 1)),
    rewardCores: 3 + Math.floor(n / 4),
  };
  return applyOverrides(cfg);
}

/**
 * Hand-tuned exceptions to the formula. Example:
 *   42: { mission: 'defend', enemyCount: 40 },
 */
export const LEVEL_OVERRIDES: Partial<Record<number, Partial<LevelConfig>>> = {};

function applyOverrides(cfg: LevelConfig): LevelConfig {
  const o = LEVEL_OVERRIDES[cfg.n];
  return o ? { ...cfg, ...o } : cfg;
}

/** Base-defence wave after level n (every DEFENSE_EVERY levels): fight at the Forge Base. */
export function defenseConfig(n: number): LevelConfig {
  const c = levelConfig(n);
  return { ...c, kind: 'normal', mission: 'basedefense', biome: 'city', defense: true, arenaSize: 130, seed: hashSeed(n * 31 + 99), parTime: 200, rewardXp: Math.round(c.rewardXp * 1.5), rewardCores: c.rewardCores * 2 };
}
