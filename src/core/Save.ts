import { HEROES, LEGACY_HERO, heroById, heroMods, type HeroDef, type HeroId } from '../data/heroes';
import { MAX_LEVEL } from '../data/levels';
import { BUILDINGS, type BuildingId } from '../data/base';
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
  /** Touch-button size multiplier. */
  btnScale: number;
  /** Per-button drag offsets [dx, dy] in px (Settings → Move controls). */
  layout: Record<string, [number, number]>;
}

export interface Building {
  lvl: number;
  /** Epoch ms when the running upgrade finishes (0 = idle). */
  until: number;
}

export interface DailyTask {
  id: string;
  goal: number;
  prog: number;
  claimed: boolean;
}

/** Lifetime counters used by daily missions and achievements. */
export interface Stats {
  kills: number;
  bossKills: number;
  wins: number;
  stars3: number;
  transforms: number;
  skills: number;
  crits: number;
  defenses: number;
  heroesUsed: string[];
}

export interface SaveData {
  v: 2;
  /** Highest level the player may start (1..100). */
  unlocked: number;
  stars: number[];
  bestTime: number[];
  xp: number;
  totalXp: number;
  cores: number;
  alloy: number;
  hero: HeroId;
  /** Heroes bought early with cores. */
  owned: HeroId[];
  rank: Record<HeroId, number>;
  skinsOwned: Record<HeroId, number[]>;
  skin: Record<HeroId, number>;
  buildings: Record<BuildingId, Building>;
  settings: Settings;
  bossesBeaten: number;
  /** Highest level after which a base-defence wave was fought. */
  defenseDone: number;
  daily: { day: string; tasks: DailyTask[] };
  achClaimed: string[];
  stats: Stats;
  noticeSeen: string;
}

const heroRecord = <T>(f: (id: HeroId) => T) => Object.fromEntries(HEROES.map((h) => [h.id, f(h.id)])) as Record<HeroId, T>;

export function defaultSave(): SaveData {
  return {
    v: 2,
    unlocked: 1,
    stars: new Array(MAX_LEVEL).fill(0),
    bestTime: new Array(MAX_LEVEL).fill(0),
    xp: 0,
    totalXp: 0,
    cores: 0,
    alloy: 0,
    hero: 'bastion',
    owned: [],
    rank: heroRecord(() => 1),
    skinsOwned: heroRecord(() => [0]),
    skin: heroRecord(() => 0),
    buildings: Object.fromEntries(BUILDINGS.map((b) => [b.id, { lvl: 0, until: 0 }])) as Record<BuildingId, Building>,
    settings: { master: 0.8, music: 0.55, sfx: 0.9, quality: 'high', sensitivity: 1, invertY: false, shake: 1, btnScale: 1, layout: {} },
    bossesBeaten: 0,
    defenseDone: 0,
    daily: { day: '', tasks: [] },
    achClaimed: [],
    stats: { kills: 0, bossKills: 0, wins: 0, stars3: 0, transforms: 0, skills: 0, crits: 0, defenses: 0, heroesUsed: [] },
    noticeSeen: '',
  };
}

const num = (v: unknown, d: number, lo = -Infinity, hi = Infinity) => (typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const isHero = (v: unknown): v is HeroId => typeof v === 'string' && HEROES.some((h) => h.id === v);
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** Load progress from localStorage. Never throws: corrupt or blocked storage → defaults. v1 saves are migrated. */
export function loadSave(): SaveData {
  const d = defaultSave();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return d;
    const o = obj(JSON.parse(raw));
    if (!o) return d;
    d.unlocked = Math.round(num(o.unlocked, 1, 1, MAX_LEVEL));
    if (Array.isArray(o.stars)) d.stars = d.stars.map((_, i) => Math.round(num((o.stars as unknown[])[i], 0, 0, 3)));
    if (Array.isArray(o.bestTime)) d.bestTime = d.bestTime.map((_, i) => num((o.bestTime as unknown[])[i], 0, 0));
    d.xp = Math.floor(num(o.xp, 0, 0));
    d.totalXp = Math.floor(num(o.totalXp, d.xp, 0));
    d.cores = Math.floor(num(o.cores, 0, 0));
    d.alloy = Math.floor(num(o.alloy, 0, 0));
    d.bossesBeaten = Math.floor(num(o.bossesBeaten, 0, 0, 10));
    d.defenseDone = Math.floor(num(o.defenseDone, 0, 0, MAX_LEVEL));
    const hero = typeof o.hero === 'string' ? (LEGACY_HERO[o.hero] ?? o.hero) : '';
    if (isHero(hero)) d.hero = hero;
    if (Array.isArray(o.owned)) d.owned = o.owned.filter(isHero);
    const rank = obj(o.rank), so = obj(o.skinsOwned), sk = obj(o.skin);
    for (const h of HEROES) {
      if (rank) d.rank[h.id] = Math.round(num(rank[h.id], 1, 1, 10));
      if (so && Array.isArray(so[h.id])) d.skinsOwned[h.id] = [0, ...(so[h.id] as unknown[]).filter((x): x is number => typeof x === 'number' && x > 0 && x < h.skins.length)];
      if (sk) {
        const s = Math.round(num(sk[h.id], 0, 0, h.skins.length - 1));
        d.skin[h.id] = d.skinsOwned[h.id].includes(s) ? s : 0;
      }
    }
    const b = obj(o.buildings);
    for (const bd of BUILDINGS) {
      const x = b ? obj(b[bd.id]) : null;
      if (x) d.buildings[bd.id] = { lvl: Math.round(num(x.lvl, 0, 0, bd.max)), until: num(x.until, 0, 0) };
    }
    // v1 → v2: shop upgrades become base buildings
    const up = obj(o.upgrades);
    if (o.v !== 2 && up) {
      const L = (k: string) => Math.round(num(up[k], 0, 0, 10));
      d.buildings.medbay.lvl = L('hp');
      d.buildings.armory.lvl = Math.max(L('dmg'), L('spin') ? 6 : L('aerial') ? 4 : L('combo4') ? 2 : 0);
      d.buildings.power.lvl = L('energy');
      d.buildings.workshop.lvl = Math.min(9, L('speed'));
      d.alloy = Math.max(d.alloy, d.unlocked * 25);
    }
    const s = obj(o.settings) as Partial<Settings> | null;
    if (s) {
      d.settings.master = num(s.master, d.settings.master, 0, 1);
      d.settings.music = num(s.music, d.settings.music, 0, 1);
      d.settings.sfx = num(s.sfx, d.settings.sfx, 0, 1);
      d.settings.sensitivity = num(s.sensitivity, 1, 0.2, 3);
      d.settings.shake = num(s.shake, 1, 0, 1);
      d.settings.btnScale = num(s.btnScale, 1, 0.7, 1.5);
      d.settings.invertY = !!s.invertY;
      if (s.quality === 'low' || s.quality === 'medium' || s.quality === 'high') d.settings.quality = s.quality;
      const lay = obj(s.layout);
      if (lay)
        for (const [k, v] of Object.entries(lay))
          if (Array.isArray(v) && v.length === 2) d.settings.layout[k] = [num(v[0], 0, -2000, 2000), num(v[1], 0, -2000, 2000)];
    }
    const dl = obj(o.daily);
    if (dl && typeof dl.day === 'string' && Array.isArray(dl.tasks)) {
      d.daily.day = dl.day;
      d.daily.tasks = (dl.tasks as unknown[])
        .map(obj)
        .filter((t): t is Record<string, unknown> => !!t && typeof t.id === 'string')
        .map((t) => ({ id: t.id as string, goal: Math.max(1, num(t.goal, 1)), prog: num(t.prog, 0, 0), claimed: !!t.claimed }));
    }
    if (Array.isArray(o.achClaimed)) d.achClaimed = o.achClaimed.filter((x): x is string => typeof x === 'string');
    const st = obj(o.stats);
    if (st) {
      for (const k of ['kills', 'bossKills', 'wins', 'stars3', 'transforms', 'skills', 'crits', 'defenses'] as const) d.stats[k] = Math.floor(num(st[k], 0, 0));
      if (Array.isArray(st.heroesUsed)) d.stats.heroesUsed = st.heroesUsed.filter(isHero);
    }
    if (o.v !== 2) d.stats.wins = Math.max(d.stats.wins, d.unlocked - 1);
    if (typeof o.noticeSeen === 'string') d.noticeSeen = o.noticeSeen;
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

/** Heroes unlock on reaching their level, or when bought with cores. */
export function heroUnlocked(d: SaveData, h: HeroDef | string) {
  const hero = typeof h === 'string' ? heroById(h) : h;
  return d.unlocked >= hero.unlockLevel || d.owned.includes(hero.id);
}

/** Building level, finishing any upgrade whose timer has run out. */
export function buildingLevel(d: SaveData, id: BuildingId, now = Date.now()) {
  const b = d.buildings[id];
  if (b.until && now >= b.until) {
    b.lvl++;
    b.until = 0;
  }
  return b.lvl;
}

/** Combined stats for a run: base buildings + hero rank + hero passives. */
export function statsFromSave(d: SaveData, heroId: HeroId = d.hero): PlayerStats {
  const h = heroById(heroId);
  const m = heroMods(h);
  const L = (id: BuildingId) => buildingLevel(d, id);
  const rank = d.rank[heroId] ?? 1;
  const armory = L('armory');
  const rk = 1 + (rank - 1) * 0.06;
  return {
    hpMul: (1 + 0.08 * L('medbay') + m.hp) * rk,
    dmgMul: (1 + 0.06 * armory + m.dmg) * rk,
    meleeMul: 1 + m.melee,
    rangedMul: 1 + m.ranged,
    speedMul: 1 + m.speed,
    vehicleMul: 1 + m.vehicle,
    energyMul: 1 + 0.1 * L('power'),
    regenMul: 1 + 0.1 * L('power') + m.regen,
    armor: m.armor,
    crit: 0.05 + m.crit,
    lifesteal: m.lifesteal,
    cdMul: 1 - m.cdr,
    dodgeMul: 1 - m.dodge,
    xpMul: 1 + 0.1 * L('training'),
    radarMul: 1 + 0.15 * L('radar'),
    combo4: armory >= 2,
    aerial: armory >= 4,
    spin: armory >= 6,
    rank,
  };
}

export const totalStars = (d: SaveData) => d.stars.reduce((a, b) => a + b, 0);
