import type { SaveData, Stats } from '../core/Save';

/** Daily missions (3 per day, picked from the pool by date) and achievements (M5). */
export type StatKey = Exclude<keyof Stats, 'heroesUsed'>;

export interface DailyDef {
  id: string;
  stat: StatKey;
  text: (goal: number) => string;
  goals: number[];
  reward: { cores: number; alloy: number };
}

export const DAILY_POOL: DailyDef[] = [
  { id: 'kills', stat: 'kills', text: (g) => `Destroy ${g} Dreadforge units`, goals: [40, 60, 80], reward: { cores: 6, alloy: 60 } },
  { id: 'wins', stat: 'wins', text: (g) => `Win ${g} missions`, goals: [2, 3, 4], reward: { cores: 8, alloy: 80 } },
  { id: 'skills', stat: 'skills', text: (g) => `Use hero skills ${g} times`, goals: [10, 15, 20], reward: { cores: 5, alloy: 50 } },
  { id: 'transforms', stat: 'transforms', text: (g) => `Transform ${g} times`, goals: [10, 15, 25], reward: { cores: 4, alloy: 50 } },
  { id: 'crits', stat: 'crits', text: (g) => `Land ${g} critical hits`, goals: [15, 25, 40], reward: { cores: 5, alloy: 60 } },
  { id: 'stars3', stat: 'stars3', text: (g) => `Earn 3 stars on ${g} missions`, goals: [1, 2, 3], reward: { cores: 8, alloy: 70 } },
];

export interface AchDef {
  id: string;
  name: string;
  desc: string;
  /** Progress value and goal. */
  prog: (d: SaveData) => number;
  goal: number;
  reward: { cores: number; alloy: number };
}

const s = (k: StatKey) => (d: SaveData) => d.stats[k];
export const ACHIEVEMENTS: AchDef[] = [
  { id: 'first', name: 'First Spark', desc: 'Win your first mission', prog: s('wins'), goal: 1, reward: { cores: 5, alloy: 50 } },
  { id: 'lvl10', name: 'Chapter One', desc: 'Reach level 11', prog: (d) => d.unlocked - 1, goal: 10, reward: { cores: 10, alloy: 120 } },
  { id: 'lvl25', name: 'Veteran', desc: 'Clear 25 levels', prog: (d) => d.unlocked - 1, goal: 25, reward: { cores: 20, alloy: 250 } },
  { id: 'lvl50', name: 'Halfway Home', desc: 'Clear 50 levels', prog: (d) => d.unlocked - 1, goal: 50, reward: { cores: 35, alloy: 400 } },
  { id: 'lvl100', name: 'Vanguard Rising', desc: 'Defeat Warlord Vexor', prog: (d) => d.bossesBeaten, goal: 10, reward: { cores: 100, alloy: 1000 } },
  { id: 'kill100', name: 'Scrap Maker', desc: 'Destroy 100 enemies', prog: s('kills'), goal: 100, reward: { cores: 8, alloy: 80 } },
  { id: 'kill1000', name: 'Forge Breaker', desc: 'Destroy 1,000 enemies', prog: s('kills'), goal: 1000, reward: { cores: 30, alloy: 300 } },
  { id: 'boss1', name: 'Titan Slayer', desc: 'Defeat a boss', prog: s('bossKills'), goal: 1, reward: { cores: 10, alloy: 100 } },
  { id: 'boss5', name: 'Titan Hunter', desc: 'Defeat 5 bosses or mini-bosses', prog: s('bossKills'), goal: 5, reward: { cores: 20, alloy: 200 } },
  { id: 'star3', name: 'Perfectionist', desc: 'Earn 3 stars on 10 missions', prog: s('stars3'), goal: 10, reward: { cores: 15, alloy: 150 } },
  { id: 'trans', name: 'Shape Shifter', desc: 'Transform 100 times', prog: s('transforms'), goal: 100, reward: { cores: 10, alloy: 100 } },
  { id: 'skill', name: 'Spark Adept', desc: 'Use hero skills 200 times', prog: s('skills'), goal: 200, reward: { cores: 15, alloy: 150 } },
  { id: 'crit', name: 'Weak Spot', desc: 'Land 300 critical hits', prog: s('crits'), goal: 300, reward: { cores: 15, alloy: 150 } },
  { id: 'heroes4', name: 'Squad Leader', desc: 'Win with 4 different heroes', prog: (d) => d.stats.heroesUsed.length, goal: 4, reward: { cores: 15, alloy: 150 } },
  { id: 'heroes8', name: 'Full Roster', desc: 'Win with all 8 heroes', prog: (d) => d.stats.heroesUsed.length, goal: 8, reward: { cores: 40, alloy: 400 } },
  { id: 'defend', name: 'Hold the Line', desc: 'Win a base-defence wave', prog: s('defenses'), goal: 1, reward: { cores: 15, alloy: 200 } },
];

export const today = () => new Date().toISOString().slice(0, 10);

/** Refresh the 3 daily missions when the date changes. Returns true if they were rerolled. */
export function refreshDailies(d: SaveData): boolean {
  const day = today();
  if (d.daily.day === day && d.daily.tasks.length) return false;
  let h = 0;
  for (const c of day) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const pool = DAILY_POOL.slice();
  const tasks = [];
  for (let i = 0; i < 3; i++) {
    const def = pool.splice(h % pool.length, 1)[0];
    h = (h * 1103515245 + 12345) >>> 0;
    tasks.push({ id: def.id, goal: def.goals[h % def.goals.length], prog: 0, claimed: false });
  }
  d.daily = { day, tasks };
  return true;
}

export const dailyDef = (id: string) => DAILY_POOL.find((x) => x.id === id)!;

/** Unclaimed rewards waiting (badge count for the Missions button). */
export function pendingRewards(d: SaveData): number {
  const daily = d.daily.tasks.filter((t) => !t.claimed && t.prog >= t.goal).length;
  const ach = ACHIEVEMENTS.filter((a) => !d.achClaimed.includes(a.id) && a.prog(d) >= a.goal).length;
  return daily + ach;
}

export const NOTICE_ID = '2.0.0';
export const NOTICE = `<h3>IRON SPARK 2.0 — The Forge Base update</h3>
<ul>
<li><b>Eight new heroes</b>, each with a vehicle form, two passives and two active skills. New heroes unlock at levels 5, 10, 20, 35, 50, 70 and 90, or buy them early with Spark Cores.</li>
<li><b>Forge Base</b>: build and upgrade the Workshop, Armory, Power Core, Med Bay, Radar, Training Hall and Defence Turrets. Every 15 levels the Dreadforge attacks the base.</li>
<li><b>New missions</b>: hack terminals, timed rescues and boss hunts, plus daily missions and achievements.</li>
<li><b>Redesigned Dreadforge</b> army, including the new Jet Raider, and a new Warlord Vexor.</li>
<li>New HUD. On phones you can resize and move the touch buttons in Settings.</li>
</ul>`;
