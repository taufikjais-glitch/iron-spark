import type { HeroId } from '../data/heroes';
import { HEROES } from '../data/heroes';
import { MAX_LEVEL } from '../data/levels';
import type { UpgradeId } from '../data/upgrades';
import type { Quality } from '../render/Renderer';
import type { PlayerStats } from '../entities/Player';

const KEY = 'ironspark.save.v1';

export interface Settings {
  master: number;
  music: number;
  sfx: number;
  quality: Quality;
  sensitivity: number;
  invertY: boolean;
  shake: number;
}

export interface SaveData {
  v: 1;
  /** Highest level the player may start (1..100). */
  unlocked: number;
  /** Best stars per level (index = level - 1). */
  stars: number[];
  bestTime: number[];
  xp: number;
  totalXp: number;
  cores: number;
  upgrades: Record<UpgradeId, number>;
  hero: HeroId;
  settings: Settings;
  bossesBeaten: number;
}

export function defaultSave(): SaveData {
  return {
    v: 1,
    unlocked: 1,
    stars: new Array(MAX_LEVEL).fill(0),
    bestTime: new Array(MAX_LEVEL).fill(0),
    xp: 0,
    totalXp: 0,
    cores: 0,
    upgrades: { hp: 0, dmg: 0, speed: 0, energy: 0, combo4: 0, aerial: 0, spin: 0 },
    hero: 'titan',
    settings: { master: 0.8, music: 0.55, sfx: 0.9, quality: 'high', sensitivity: 1, invertY: false, shake: 1 },
    bossesBeaten: 0,
  };
}

const num = (v: unknown, d: number, lo = -Infinity, hi = Infinity) => (typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

/** Load progress from localStorage. Never throws: corrupt or blocked storage → defaults. */
export function loadSave(): SaveData {
  const d = defaultSave();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return d;
    const o = JSON.parse(raw) as Partial<SaveData>;
    if (!o || typeof o !== 'object') return d;
    d.unlocked = Math.round(num(o.unlocked, 1, 1, MAX_LEVEL));
    if (Array.isArray(o.stars)) d.stars = d.stars.map((_, i) => Math.round(num(o.stars![i], 0, 0, 3)));
    if (Array.isArray(o.bestTime)) d.bestTime = d.bestTime.map((_, i) => num(o.bestTime![i], 0, 0));
    d.xp = Math.floor(num(o.xp, 0, 0));
    d.totalXp = Math.floor(num(o.totalXp, d.xp, 0));
    d.cores = Math.floor(num(o.cores, 0, 0));
    d.bossesBeaten = Math.floor(num(o.bossesBeaten, 0, 0, 10));
    if (o.upgrades && typeof o.upgrades === 'object')
      for (const k of Object.keys(d.upgrades) as UpgradeId[]) d.upgrades[k] = Math.floor(num((o.upgrades as Record<string, unknown>)[k], 0, 0, 10));
    if (typeof o.hero === 'string' && HEROES.some((h) => h.id === o.hero)) d.hero = o.hero as HeroId;
    const s = o.settings as Partial<Settings> | undefined;
    if (s && typeof s === 'object') {
      d.settings.master = num(s.master, d.settings.master, 0, 1);
      d.settings.music = num(s.music, d.settings.music, 0, 1);
      d.settings.sfx = num(s.sfx, d.settings.sfx, 0, 1);
      d.settings.sensitivity = num(s.sensitivity, 1, 0.2, 3);
      d.settings.shake = num(s.shake, 1, 0, 1);
      d.settings.invertY = !!s.invertY;
      if (s.quality === 'low' || s.quality === 'medium' || s.quality === 'high') d.settings.quality = s.quality;
    }
  } catch (e) {
    console.warn('Iron Spark: could not read save, starting fresh.', e);
  }
  return d;
}

export function writeSave(d: SaveData): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(d));
    return true;
  } catch (e) {
    console.warn('Iron Spark: could not write save (storage full or blocked).', e);
    return false;
  }
}

export function clearSave() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/** A hero is unlocked once the level before its unlock level has been cleared. */
export function heroUnlocked(d: SaveData, unlockAfter: number) {
  return unlockAfter === 0 || d.unlocked > unlockAfter;
}

export function statsFromSave(d: SaveData): PlayerStats {
  const u = d.upgrades;
  return {
    hpMul: 1 + 0.1 * u.hp,
    dmgMul: 1 + 0.08 * u.dmg,
    speedMul: 1 + 0.04 * u.speed,
    energyMul: 1 + 0.12 * u.energy,
    combo4: u.combo4 > 0,
    aerial: u.aerial > 0,
    spin: u.spin > 0,
  };
}

export const totalStars = (d: SaveData) => d.stars.reduce((a, b) => a + b, 0);
